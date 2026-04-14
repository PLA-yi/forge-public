'use client';
import { useEffect, useState, useRef, useMemo } from 'react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import Link from 'next/link';

// ============ TYPES ============
interface Article {
 id: string; title: string; url: string; source_id: string;
 category: string; tags: string[]; importance_score: number;
 content_signal?: number; published_at: string | null;
 content?: string; author?: string; feed_score?: number;
}

interface DigestGroup {
 category: string; label: string; icon: string;
 total: number; top_importance: number; preview: Article[];
}

interface CanvasCard {
 id: string;
 type: 'article' | 'mindmap' | 'kg' | 'blog' | 'podcast' | 'category' | 'group' | 'search_result';
 isDefault?: boolean;
 groupId?: string;
 x: number;
 y: number;
 // article card
 article?: Article;
 // category card
 categoryLabel?: string;
 categoryIcon?: string;
 articles?: Article[];
 // search result card
 searchResult?: { source: 'web' | 'archive'; id: string; title: string; url: string; content: string; source_id?: string | null; engine?: string | null };
 // search collection card
 searchResults?: { source: 'web' | 'archive'; id: string; title: string; url: string; content: string; source_id?: string | null; engine?: string | null }[];
 // generated card
 label?: string;
 data?: any;
 content?: string;
 loading?: boolean;
 sourceCardId?: string;
}

interface Workspace {
 id: string;
 name: string;
 cards: CanvasCard[];
 camera: { x: number; y: number; z: number };
}

// ============ MAIN PAGE ============
export default function WorkspacePage() {
 const { user, loading, logout } = useAuth();

 // Source panel
 const [articles, setArticles] = useState<Article[]>([]);
 const [category, setCategory] = useState('');
 const [activeCategories, setActiveCategories] = useState<string[]>([]);
 const [searchQuery, setSearchQuery] = useState('');
 const [sidebarTab, setSidebarTab] = useState(0);
 const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingArticles, setPendingArticles] = useState<any[]>([]);
 const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; cx: number; cy: number } | null>(null);
 const [groupMenu, setGroupMenu] = useState<{ groupId: string; x: number; y: number } | null>(null);
 const [groupGenerating, setGroupGenerating] = useState<string | null>(null);
 const [floatMenuOpen, setFloatMenuOpen] = useState(false);
 const [summaryMenuOpen, setSummaryMenuOpen] = useState(false);
 const [logoMenuOpen, setLogoMenuOpen] = useState(false);
 const [priorityFilter, setPriorityFilter] = useState(0);
 const [fetching, setFetching] = useState(false);
 const [digestGroups, setDigestGroups] = useState<DigestGroup[]>([]);

 // Workspaces — persisted to localStorage
 const defaultWs: Workspace[] = [{ id: 'ws-1', name: '工作区 1', cards: [], camera: { x: 0, y: 0, z: 1 } }];
 const [workspaces, setWorkspaces] = useState<Workspace[]>(defaultWs);
 // Undo/Redo history stack
 const historyStack = useRef<Workspace[][]>([]);
 const futureStack = useRef<Workspace[][]>([]);
 const isUndoRedo = useRef(false);
 const [activeWsId, setActiveWsId] = useState('ws-1');
 const [wsLoaded, setWsLoaded] = useState(false);

 // Load from localStorage after mount (avoids hydration mismatch)
 useEffect(() => {
 try {
 const saved = localStorage.getItem('forge_workspaces');
 if (saved) {
 const loaded = JSON.parse(saved);
 // Auto-center camera on cards for each workspace
 for (const ws of loaded) {
 if (ws.cards && ws.cards.length > 0) {
 const xs = ws.cards.map((c: any) => c.x || 0);
 const ys = ws.cards.map((c: any) => c.y || 0);
 const minX = Math.min(...xs);
 const maxX = Math.max(...xs);
 const minY = Math.min(...ys);
 const maxY = Math.max(...ys);
 const centerX = (minX + maxX) / 2 + 140;
 const centerY = (minY + maxY) / 2 + 80;
 const viewW = typeof window !== 'undefined' ? window.innerWidth : 1200;
 const viewH = typeof window !== 'undefined' ? window.innerHeight : 800;
 ws.camera = { x: viewW / 2 - centerX, y: viewH / 2 - centerY, z: 1 };
 }
 }
 setWorkspaces(loaded);
 }
 const activeId = localStorage.getItem('forge_active_ws');
 if (activeId) setActiveWsId(activeId);
 } catch {}
 setWsLoaded(true);
 }, []);

 // BUG2 fix: poll forge_workspaces + listen to storage events for cross-page sync
 useEffect(() => {
 if (!wsLoaded) return;
 const syncFromLS = () => {
 try {
 const wsRaw = localStorage.getItem('forge_workspaces');
 if (!wsRaw) return;
 const lsWs = JSON.parse(wsRaw);
 setWorkspaces(prev => {
 // Merge: keep all local cards and add new cards from localStorage
 const merged = lsWs.map((lsW: any) => {
 const localW = prev.find((p: any) => p.id === lsW.id);
 if (!localW) return lsW;
 const localIds = new Set(localW.cards.map((c: any) => c.id));
 const newCards = lsW.cards.filter((c: any) => !localIds.has(c.id) && !tombstones.current.has(c.id));
 if (newCards.length === 0) return localW;
 return { ...localW, cards: [...localW.cards, ...newCards] };
 });
 if (JSON.stringify(merged) === JSON.stringify(prev)) return prev;
 return merged;
 });
 } catch {}
 };
 const t = setInterval(syncFromLS, 1500);
 const onStorage = (e: StorageEvent) => {
 if (e.key === 'forge_workspaces') syncFromLS();
 };
 window.addEventListener('storage', onStorage);
 return () => { clearInterval(t); window.removeEventListener('storage', onStorage); };
 }, [wsLoaded]);

 // Save to localStorage on change + push to history
 useEffect(() => {
 if (!wsLoaded) return;
 try {
 localStorage.setItem('forge_workspaces', JSON.stringify(workspaces));
 localStorage.setItem('forge_active_ws', activeWsId);
 } catch {}
 if (!isUndoRedo.current) {
 // Snapshot to history (skip if same as last)
 const snapshot = JSON.parse(JSON.stringify(workspaces));
 const last = historyStack.current[historyStack.current.length - 1];
 if (!last || JSON.stringify(last) !== JSON.stringify(snapshot)) {
 historyStack.current.push(snapshot);
 if (historyStack.current.length > 50) historyStack.current.shift();
 futureStack.current = []; // clear redo on new action
 }
 }
 isUndoRedo.current = false;
 }, [workspaces, activeWsId, wsLoaded]);

 const activeWs = workspaces.find(w => w.id === activeWsId)!;

 // Derived from active workspace
 const cards = activeWs.cards;
 // Keep ref in sync for use inside drag closures
 useEffect(() => { cardsRef.current = cards; }, [cards]);
 const setCards = (updater: CanvasCard[] | ((prev: CanvasCard[]) => CanvasCard[])) => {
 setWorkspaces(prev => prev.map(w => w.id === activeWsId
 ? { ...w, cards: typeof updater === 'function' ? updater(w.cards) : updater }
 : w
 ));
 };

 // Hybrid web+archive search expansion from a selected article card
 const handleExpandSearch = async (sourceCard: any) => {
   const aid = sourceCard?.article?.id;
   if (!aid) return;
   try {
     const resp = await api.expandSearch({ article_ids: [aid], max_web: 8, max_archive: 4 });
     const results: any[] = resp?.results || [];
     if (results.length === 0) return;
     const sourceW = sourceCard.type === 'category' ? 420 : sourceCard.type === 'article' ? 260 : 320;
     const newCard: CanvasCard = {
       id: `search-col-${Date.now()}`,
       type: 'search_result' as const,
       x: (sourceCard.x || 0) + sourceW + 30,
       y: sourceCard.y || 0,
       label: '🔍 ' + (sourceCard.article?.title?.slice(0, 20) || '搜索') + ' 相关',
       searchResults: results,
       sourceCardId: sourceCard.id,
     };
     setCards(prev => [...prev, newCard]);
     setExpandedCardId(null);
   } catch (e) {
     console.error('expand search failed', e);
   }
 };

 // Canvas
 const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
 const [activeId, setActiveId] = useState<string | null>(null);
 const [draggingOver, setDraggingOver] = useState(false);
 const canvasRef = useRef<HTMLDivElement>(null);
 const [dragState, setDragState] = useState<{ cardId: string; startX: number; startY: number; cx: number; cy: number } | null>(null);
 const dragInitialChildrenOffsets = useRef<Map<string, { ox: number; oy: number }>>(new Map());
 // Tombstones: card ids deleted by this iframe, prevent sync from re-adding
 const tombstones = useRef<Set<string>>(new Set());
 // Strict grid layout: pack cards into row × cols grid based on order
 useEffect(() => {
 if (!wsLoaded) return;
 if (dragState) return;
 const GAP = 16;
 const CARD_H = 150;
 setWorkspaces(prev => {
 let changed = false;
 const next = prev.map(ws => {
 const groups = ws.cards.filter((c: any) => c.type === 'group');
 if (groups.length === 0) return ws;
 let newCards = [...ws.cards];
 for (const group of groups) {
 // Determine columns: use group.cols if set, else infer from current spread (default 2 if 4+ cards)
 let kids = newCards.filter((c: any) => (c as any).groupId === group.id);
 // Use max card width in this group
 const CARD_W = kids.some((k: any) => k.type === 'search_result') ? 320 : 260;
 const stepX = CARD_W + GAP;
 const stepY = CARD_H + GAP;
 if (kids.length === 0) continue;
 const explicitCols = (group as any).cols;
 let cols: number;
 if (explicitCols) {
 cols = explicitCols;
 } else {
 // Infer from current x spread (count distinct columns)
 const xs = kids.map((k: any) => k.x);
 const minX = Math.min(...xs);
 const maxX = Math.max(...xs);
 cols = Math.max(1, Math.round((maxX - minX) / stepX) + 1);
 }
 // Sort kids by current y, then x to preserve user's order
 const sorted = [...kids].sort((a: any, b: any) => {
 const rowA = Math.round((a.y - Math.min(...kids.map((k: any) => k.y))) / stepY);
 const rowB = Math.round((b.y - Math.min(...kids.map((k: any) => k.y))) / stepY);
 if (rowA !== rowB) return rowA - rowB;
 return a.x - b.x;
 });
 // Pack into strict grid using group's stored x/y as origin
 const originX = group.x + GAP;
 const originY = group.y + GAP;
 sorted.forEach((kid: any, i: number) => {
 const col = i % cols;
 const row = Math.floor(i / cols);
 const nx = originX + col * stepX;
 const ny = originY + row * stepY;
 if (kid.x !== nx || kid.y !== ny) {
 changed = true;
 const idx = newCards.findIndex((c: any) => c.id === kid.id);
 if (idx >= 0) newCards[idx] = { ...newCards[idx], x: nx, y: ny };
 }
 });
 }
 return changed ? { ...ws, cards: newCards } : ws;
 });
 return changed ? next : prev;
 });
 }, [workspaces, wsLoaded, dragState]);

 // Drag-over state for insertion preview (Figma-style)
 const [dragOver, setDragOver] = useState<{ groupId: string | null; insertIndex: number } | null>(null);
 const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
 const [detailArticle, setDetailArticle] = useState<Article | null>(null);
 const [detailSearchResult, setDetailSearchResult] = useState<{ title: string; url: string; content: string; source: string; engine?: string | null; source_id?: string | null } | null>(null);
 const [chatInput, setChatInput] = useState('');
 const [chatModel, setChatModel] = useState<'flash' | 'balanced' | 'think'>('balanced');
 const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'ai'; text: string }[]>([]);
 const [chatStreaming, setChatStreaming] = useState(false);
 const [chatPanelOpen, setChatPanelOpen] = useState(false);
 const [chatCollapsed, setChatCollapsed] = useState(false);
 const chatEndRef = useRef<HTMLDivElement>(null);
 const chatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
 const [marquee, setMarquee] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(null);

 // Auto scroll chat to bottom
 useEffect(() => {
 chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
 }, [chatMessages]);
 const [editingWsId, setEditingWsId] = useState<string | null>(null);
 const [wsDragId, setWsDragId] = useState<string | null>(null);
 const [wsDragOverId, setWsDragOverId] = useState<string | null>(null);
 const [expandedWsIds, setExpandedWsIds] = useState<Set<string>>(new Set());
 const toggleWsExpand = (id: string) => setExpandedWsIds(prev => {
 const next = new Set(prev);
 next.has(id) ? next.delete(id) : next.add(id);
 return next;
 });
 const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(new Set());
 const toggleCardExpand = (id: string) => setExpandedCardIds(prev => {
 const next = new Set(prev);
 next.has(id) ? next.delete(id) : next.add(id);
 return next;
 });

 // Camera synced with active workspace
 const camera = activeWs.camera;
 const setCamera = (updater: { x: number; y: number; z: number } | ((prev: { x: number; y: number; z: number }) => { x: number; y: number; z: number })) => {
 setWorkspaces(prev => prev.map(w => w.id === activeWsId
 ? { ...w, camera: typeof updater === 'function' ? updater(w.camera) : updater }
 : w
 ));
 };
 const [panDrag, setPanDrag] = useState<{ startX: number; startY: number; camX: number; camY: number } | null>(null);

 // Sidebar split
 const [splitY, setSplitY] = useState(250);
 const [splitDrag, setSplitDrag] = useState<{ startY: number; startSplit: number } | null>(null);
 useEffect(() => {
 if (!splitDrag) return;
 const onMove = (e: MouseEvent) => {
 const newY = splitDrag.startSplit + e.clientY - splitDrag.startY;
 setSplitY(Math.max(100, Math.min(newY, window.innerHeight - 200)));
 };
 const onUp = () => setSplitDrag(null);
 window.addEventListener('mousemove', onMove);
 window.addEventListener('mouseup', onUp);
 return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
 }, [splitDrag]);

 // === SINGLE unified handler for ALL zoom/pan ===
 // Blocks browser zoom everywhere. Applies canvas zoom only when over canvas.
 // Safari pinch-to-zoom uses gesture events (not wheel), so handle them here.
 const gestureCb = useRef<{ start: (e: any) => void; change: (e: any) => void }>({
 start: () => {}, change: () => {},
 });
 const lastGestureScale = useRef(1);
 gestureCb.current.start = (e: any) => {
 e.preventDefault();
 lastGestureScale.current = e.scale;
 };
 gestureCb.current.change = (e: any) => {
 e.preventDefault();
 const overCanvas = canvasRef.current?.contains(e.target as Node);
 if (!overCanvas) return;
 const rect = canvasRef.current!.getBoundingClientRect();
 const mx = e.clientX - rect.left;
 const my = e.clientY - rect.top;
 const delta = e.scale / lastGestureScale.current;
 lastGestureScale.current = e.scale;
 setCamera(c => {
 const nz = Math.min(Math.max(c.z * delta, 0.2), 3);
 const s = nz / c.z;
 return { x: mx - s * (mx - c.x), y: my - s * (my - c.y), z: nz };
 });
 };
 useEffect(() => {
 const onStart = (e: any) => gestureCb.current.start(e);
 const onChange = (e: any) => gestureCb.current.change(e);
 const prevent = (e: Event) => e.preventDefault();
 document.addEventListener('gesturestart', onStart, { passive: false });
 document.addEventListener('gesturechange', onChange, { passive: false });
 document.addEventListener('gestureend', prevent, { passive: false });
 return () => {
 document.removeEventListener('gesturestart', onStart);
 document.removeEventListener('gesturechange', onChange);
 document.removeEventListener('gestureend', prevent);
 };
 }, []);

 // ============ DATA LOADING ============
 useEffect(() => { if (user) loadDigest(); }, [user]);
 useEffect(() => { if (user && category) loadFeed(); }, [user, category]);

 const todayParams = () => {
 // 本地时区日期，避免 toISOString 在 UTC+N 把日期退一天
 const d = new Date();
 const today = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 return { since: today + 'T00:00:00', until: today + 'T23:59:59' };
 };

 const loadDigest = async () => {
 try {
 const data = await api.getDigest(todayParams());
 setDigestGroups(data.groups || []);
 if (data.groups?.length > 0 && !category) setCategory(data.groups[0].category);
 } catch {}
 };

 const loadFeed = async () => {
 setFetching(true);
 try {
 const tp = todayParams();
 const cats = activeCategories.length > 0 ? activeCategories : (category ? [category] : []);
 let allItems: Article[] = [];
 if (cats.length > 0) {
 const results = await Promise.all(cats.map(c => api.getFeed({ limit: '50', category: c, ...tp }).catch(() => ({ items: [] }))));
 allItems = results.flatMap((r: any) => r.items || []);
 allItems.sort((a, b) => (b.importance_score || 0) - (a.importance_score || 0));
 } else {
 const data = await api.getFeed({ limit: '100', ...tp });
 allItems = data.items || [];
 }
 setArticles(allItems);
 } catch {}
 setFetching(false);
 };

 const doSearch = async () => {
 if (!searchQuery.trim()) { loadFeed(); return; }
 setFetching(true);
 try {
 const data = await api.search({ q: searchQuery, limit: '100' });
 setArticles(data.items || []);
 } catch {}
 setFetching(false);
 };

 const wsCounter = useRef(workspaces.length);
 const newWorkspace = () => {
 wsCounter.current += 1;
 const id = `ws-${Date.now()}`;
 const ws: Workspace = { id, name: `工作区 ${wsCounter.current}`, cards: [], camera: { x: 0, y: 0, z: 1 } };
 setWorkspaces(prev => [...prev, ws]);
 setActiveWsId(id);
 setSelectedIds(new Set());
 setActiveId(null);
 };

 const switchWorkspace = (id: string) => {
 setActiveWsId(id);
 setSelectedIds(new Set());
 setActiveId(null);
 };

 const renameWorkspace = (id: string, name: string) => {
 setWorkspaces(prev => prev.map(w => w.id === id ? { ...w, name } : w));
 };

 const deleteWorkspace = (id: string) => {
 if (workspaces.length <= 1) return;
 setWorkspaces(prev => prev.filter(w => w.id !== id));
 if (activeWsId === id) setActiveWsId(workspaces.find(w => w.id !== id)!.id);
 };

 // ============ DRAG FROM SOURCE ============
 const onDragStart = (e: React.DragEvent, article: Article) => {
 e.dataTransfer.setData('application/json', JSON.stringify(article));
 e.dataTransfer.effectAllowed = 'copy';
 };
 const onCanvasDragOver = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDraggingOver(true); };
 const onCanvasDragLeave = () => setDraggingOver(false);
 const onCanvasDrop = async (e: React.DragEvent) => {
 e.preventDefault(); setDraggingOver(false);
 const rect = canvasRef.current?.getBoundingClientRect();
 const dropX = (e.clientX - (rect?.left || 0) - camera.x) / camera.z;
 const dropY = (e.clientY - (rect?.top || 0) - camera.y) / camera.z;

 // Category drop
 const catData = e.dataTransfer.getData('application/forge-category');
 if (catData) {
 try {
 const { category: cat, label, icon } = JSON.parse(catData);
 if (cards.some(c => c.id === `cat-${cat}`)) return;
 // Fetch articles for this category (today only)
 const data = await api.getFeed({ limit: '100', category: cat, ...todayParams() });
 const items: Article[] = data.items || [];
 setCards(prev => [...prev, {
 id: `cat-${cat}`, type: 'category',
 categoryLabel: label, categoryIcon: icon, articles: items,
 x: dropX - 200, y: dropY - 20,
 }]);
 } catch {}
 return;
 }

 // Article drop
 try {
 const article: Article = JSON.parse(e.dataTransfer.getData('application/json'));
 if (cards.some(c => c.id === article.id)) return;
 let full = article;
 try { full = await api.getArticle(article.id); } catch {}
 setCards(prev => [
 // Remove article from any category card that contains it
 ...prev.map(c => c.type === 'category' && c.articles
 ? { ...c, articles: c.articles.filter(a => a.id !== full.id) }
 : c
 ),
 { id: full.id, type: 'article', article: full, x: dropX - 120, y: dropY - 40 },
 ]);
 api.recordAction(article.id, 'view').catch(() => {});
 } catch {}
 };

 // ============ CARD DRAG WITHIN CANVAS ============
 const wasDragged = useRef(false);
 const onCardMouseDown = (e: React.MouseEvent, card: CanvasCard) => {
 const el = e.target as HTMLElement;
 if (el.closest('button') || el.closest('[data-draggable-article]')) return;
 e.stopPropagation();
 wasDragged.current = false;
 // If dragging a group, capture child offsets ONCE at drag start
 if ((card as any).type === 'group') {
 const offsets = new Map<string, { ox: number; oy: number }>();
 for (const c of cardsRef.current) {
 if ((c as any).groupId === card.id) {
 offsets.set(c.id, { ox: c.x - card.x, oy: c.y - card.y });
 }
 }
 dragInitialChildrenOffsets.current = offsets;
 } else {
 dragInitialChildrenOffsets.current = new Map();
 }
 setDragState({ cardId: card.id, startX: e.clientX, startY: e.clientY, cx: card.x, cy: card.y });
 };
 useEffect(() => {
 if (!dragState) return;
 const onMove = (e: MouseEvent) => {
 const dx = e.clientX - dragState.startX;
 const dy = e.clientY - dragState.startY;
 if (!wasDragged.current && Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
 wasDragged.current = true;
 // Compute drag-over group and insertion index (Figma-style)
 const draggedCard = cardsRef.current.find(c => c.id === dragState.cardId);
 if (draggedCard && draggedCard.type === 'article') {
 const newX = dragState.cx + dx;
 const newY = dragState.cy + dy;
 const cardCenterX = newX + 130;
 const cardCenterY = newY + 75;
 // Find which group contains this center
 const GAP = 16;
 const childW = 260;
 const childH = 150;
 let foundGroup: any = null;
 const _cardsNow = cardsRef.current;
 for (const g of _cardsNow) {
 if (g.type !== 'group') continue;
 const kids = _cardsNow.filter((c: any) => (c as any).groupId === g.id && c.id !== dragState.cardId);
 if (kids.length === 0) {
 const gw = childW + GAP * 2;
 const gh = childH + GAP * 2;
 if (cardCenterX >= g.x && cardCenterX <= g.x + gw && cardCenterY >= g.y && cardCenterY <= g.y + gh) {
 foundGroup = g; break;
 }
 continue;
 }
 const minX = Math.min(...kids.map((k: any) => k.x)) - GAP;
 const minY = Math.min(...kids.map((k: any) => k.y)) - GAP;
 const maxX = Math.max(...kids.map((k: any) => k.x)) + childW + GAP;
 const maxY = Math.max(...kids.map((k: any) => k.y)) + childH + GAP;
 if (cardCenterX >= minX && cardCenterX <= maxX && cardCenterY >= minY && cardCenterY <= maxY) {
 foundGroup = g; break;
 }
 }
 if (foundGroup) {
 const kids = _cardsNow.filter((c: any) => (c as any).groupId === foundGroup.id && c.id !== dragState.cardId);
 const sorted = [...kids].sort((a: any, b: any) => a.y - b.y);
 let insertIndex = sorted.length;
 for (let i = 0; i < sorted.length; i++) {
 if (cardCenterY < sorted[i].y + childH / 2) {
 insertIndex = i;
 break;
 }
 }
 setDragOver({ groupId: foundGroup.id, insertIndex });
 } else {
 setDragOver(null);
 }
 }
 setCards(prev => {
 const dragged = prev.find(c => c.id === dragState.cardId);
 if (!dragged) return prev;
 // If dragging a group, also move all its children using STABLE offsets captured at drag start
 if ((dragged as any).type === 'group') {
 const offsets = dragInitialChildrenOffsets.current;
 const newGx = dragState.cx + dx;
 const newGy = dragState.cy + dy;
 return prev.map(c => {
 if (c.id === dragged.id) return { ...c, x: newGx, y: newGy };
 const off = offsets.get(c.id);
 if (off) return { ...c, x: newGx + off.ox, y: newGy + off.oy };
 return c;
 });
 }
 // Normal card drag
 return prev.map(c => c.id === dragState.cardId
 ? { ...c, x: dragState.cx + dx, y: dragState.cy + dy } : c);
 });
 };
 const onUp = () => {
 const currentDragOver = dragOver;
 setDragOver(null);
 if (wasDragged.current && dragState) {
 setCards(prev => {
 const card = prev.find((c: any) => c.id === dragState.cardId);
 if (!card) return prev;
 // Don't process group drag (group moves its children but doesn't change membership)
 if ((card as any).type === 'group') return prev;
 // Only article-like cards can be in groups
 if (card.type !== 'article') return prev;
 // Compute card center
 const cx = card.x + 130;
 const cy = card.y + 90;
 // Check all groups - find the one that contains this point
 const groupBounds = (g: any, allCards: any[]) => {
 // EXCLUDE the dragged card so bounds reflect where the group is WITHOUT the card
 const kids = allCards.filter((c: any) => (c as any).groupId === g.id && c.id !== card.id);
 const childW = 260;
 const childH = 150;
 const padX = 16;
 const padY = 16;
 const padBottom = 16;
 if (kids.length === 0) {
 // Empty group: use the group's own stored x/y with default size
 return { x: g.x, y: g.y, w: childW + padX * 2, h: childH + padY + padBottom };
 }
 const lefts = kids.map((c: any) => c.x);
 const tops = kids.map((c: any) => c.y);
 const minX = Math.min(...lefts);
 const minY = Math.min(...tops);
 const maxX = Math.max(...lefts) + childW;
 const maxY = Math.max(...tops) + childH;
 const fx = minX - padX;
 const fy = minY - padY;
 const fw = (maxX - minX) + padX * 2;
 const fh = (maxY - minY) + padY + padBottom;
 return { x: fx, y: fy, w: fw, h: fh };
 };
 // PLAN B: Sticky group membership
 // 1) Find target group via bbox with TOLERANCE 100px
 // 2) If still in original group's tolerance zone → keep original
 // 3) If hit another group → switch
 // 4) If outside all + distance > 200px from original → leave
 // 5) Otherwise → keep original
 const STICK_TOLERANCE = 100;
 const LEAVE_DISTANCE = 200;
 const oldGroupIdEarly: any = (card as any).groupId;
 // Find which group's bbox (with tolerance) contains the drop point
 let hitGroupId: string | undefined = undefined;
 for (const g of prev) {
 if (g.type !== 'group') continue;
 const b = groupBounds(g, prev);
 if (cx >= b.x - STICK_TOLERANCE && cx <= b.x + b.w + STICK_TOLERANCE &&
 cy >= b.y - STICK_TOLERANCE && cy <= b.y + b.h + STICK_TOLERANCE) {
 hitGroupId = g.id;
 // Prefer the original group if we hit it
 if (g.id === oldGroupIdEarly) break;
 }
 }
 let targetGroupId: string | undefined = hitGroupId;
 // If didn't hit any group with tolerance, check leave distance from original
 if (!hitGroupId && oldGroupIdEarly) {
 const oldGroup = prev.find((g: any) => g.id === oldGroupIdEarly);
 if (oldGroup) {
 const ob = groupBounds(oldGroup, prev);
 const ocx = ob.x + ob.w / 2;
 const ocy = ob.y + ob.h / 2;
 const dist = Math.hypot(cx - ocx, cy - ocy);
 if (dist < LEAVE_DISTANCE) {
 // Not far enough → stay in original group
 targetGroupId = oldGroupIdEarly;
 }
 // else: dist >= LEAVE_DISTANCE → targetGroupId stays undefined → leave
 }
 }
 const cardW = 260;
 const cardH = 150;
 const gap = 16;
 const stepX = cardW + gap;
 const stepY = cardH + gap;
 const oldGroupId: any = (card as any).groupId;
 // Compute final position for the dragged card (and possibly a swap target)
 let finalX = card.x;
 let finalY = card.y;
 let swapTargetId: string | null = null;
 let swapTargetX = 0;
 let swapTargetY = 0;
 if (targetGroupId) {
 const group = prev.find((c: any) => c.id === targetGroupId);
 const siblings = prev.filter((c: any) => (c as any).groupId === targetGroupId && c.id !== card.id);
 let originX: number, originY: number;
 if (siblings.length === 0) {
 originX = group!.x + gap;
 originY = group!.y + gap;
 } else {
 originX = Math.min(...siblings.map((s: any) => s.x));
 originY = Math.min(...siblings.map((s: any) => s.y));
 }
 let targetCol = Math.round((card.x - originX) / stepX);
 let targetRow = Math.round((card.y - originY) / stepY);
 if (targetCol < 0) targetCol = 0;
 if (targetRow < 0) targetRow = 0;
 let oldCol = -1, oldRow = -1;
 if (oldGroupId === targetGroupId) {
 oldCol = Math.round((dragState.cx - originX) / stepX);
 oldRow = Math.round((dragState.cy - originY) / stepY);
 }
 const occupantSibling = siblings.find((s: any) => {
 const col = Math.round((s.x - originX) / stepX);
 const row = Math.round((s.y - originY) / stepY);
 return col === targetCol && row === targetRow;
 });
 if (occupantSibling && oldGroupId === targetGroupId && oldCol >= 0 && (oldCol !== targetCol || oldRow !== targetRow)) {
 swapTargetId = occupantSibling.id;
 swapTargetX = originX + oldCol * stepX;
 swapTargetY = originY + oldRow * stepY;
 } else if (occupantSibling) {
 const occupied = new Set(siblings.map((s: any) => {
 const col = Math.round((s.x - originX) / stepX);
 const row = Math.round((s.y - originY) / stepY);
 return `${col},${row}`;
 }));
 const queue: [number, number][] = [[targetCol, targetRow]];
 const visited = new Set<string>([`${targetCol},${targetRow}`]);
 let found: [number, number] | null = null;
 while (queue.length > 0 && !found) {
 const [col, row] = queue.shift()!;
 for (const [nc, nr] of [[col, row + 1], [col + 1, row], [col, row - 1], [col - 1, row]] as [number, number][]) {
 if (nc < 0 || nr < 0) continue;
 const k = `${nc},${nr}`;
 if (visited.has(k)) continue;
 visited.add(k);
 if (!occupied.has(k)) { found = [nc, nr]; break; }
 queue.push([nc, nr]);
 }
 }
 if (found) { targetCol = found[0]; targetRow = found[1]; }
 }
 finalX = originX + targetCol * stepX;
 finalY = originY + targetRow * stepY;
 }
 // Pure functional update: build new array with ONLY the dragged card (and swap target) modified
 let result = prev.map((c: any) => {
 if (c.id === card.id) {
 return { ...c, groupId: targetGroupId, x: finalX, y: finalY };
 }
 if (swapTargetId && c.id === swapTargetId) {
 return { ...c, x: swapTargetX, y: swapTargetY };
 }
 return c;
 });
 // If card LEFT a group (oldGroupId set, targetGroupId different/undefined),
 // re-pack the remaining children of the OLD group to fill the gap
 if (oldGroupId && oldGroupId !== targetGroupId) {
 const oldGroup = result.find((c: any) => c.id === oldGroupId);
 if (oldGroup) {
 const remaining = result.filter((c: any) => (c as any).groupId === oldGroupId);
 if (remaining.length > 0) {
 // Sort by current y, then x to preserve order
 const sorted = [...remaining].sort((a: any, b: any) => {
 if (Math.abs(a.y - b.y) > 50) return a.y - b.y;
 return a.x - b.x;
 });
 // Derive cols from current spread
 const xs = remaining.map((c: any) => c.x);
 const cardW2 = 260;
 const stepX2 = cardW2 + gap;
 const stepY2 = cardH + gap;
 const minX = Math.min(...xs);
 const maxX = Math.max(...xs);
 const cols = Math.max(1, Math.round((maxX - minX) / stepX2) + 1);
 const originX2 = oldGroup.x + gap;
 const originY2 = oldGroup.y + gap;
 // Build new positions for remaining cards
 const repositioned = new Map<string, { x: number; y: number }>();
 sorted.forEach((kid: any, i: number) => {
 const col = i % cols;
 const row = Math.floor(i / cols);
 repositioned.set(kid.id, {
 x: originX2 + col * stepX2,
 y: originY2 + row * stepY2,
 });
 });
 result = result.map((c: any) => {
 const np = repositioned.get(c.id);
 if (np) return { ...c, x: np.x, y: np.y };
 return c;
 });
 }
 }
 }
 return result;
 });
 }
 setDragState(null);
 };
 window.addEventListener('mousemove', onMove);
 window.addEventListener('mouseup', onUp);
 return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
 }, [dragState]);

 // ============ SELECTION ============
 const selectCard = (id: string, e: React.MouseEvent) => {
 e.stopPropagation();
 setSelectedIds(new Set([id]));
 setActiveId(id);
 };
 const removeCard = (id: string) => {
 tombstones.current.add(id);
 setCards(prev => prev.filter(c => c.id !== id));
 setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n; });
 if (activeId === id) setActiveId(null);
 };
 const marqueeUsed = useRef(false);
 const onCanvasClick = () => {
 if (marqueeUsed.current) { marqueeUsed.current = false; return; }
 setSelectedIds(new Set()); setActiveId(null); setDetailArticle(null); setDetailSearchResult(null); setSummaryMenuOpen(false);
 };

 // Pan: mousedown on empty canvas area (not on a card)
 const cameraRef = useRef(camera);
 cameraRef.current = camera;

 const onCanvasMouseDown = (e: React.MouseEvent) => {
 const el = e.target as HTMLElement;
 if (el.closest('[data-card]') || el.closest('button') || el.closest('input') || el.closest('textarea')) return;
 e.preventDefault();
 // Middle mouse button or space held: pan canvas
 if (e.button === 1) {
 const cam = cameraRef.current;
 setPanDrag({ startX: e.clientX, startY: e.clientY, camX: cam.x, camY: cam.y });
 } else {
 // Left click: start marquee selection
 setMarquee({ startX: e.clientX, startY: e.clientY, curX: e.clientX, curY: e.clientY });
 }
 };
 const canvasInnerRef = useRef<HTMLDivElement>(null);

 useEffect(() => {
 if (!panDrag) return;
 const onMove = (e: MouseEvent) => {
 setCamera(c => ({ ...c, x: panDrag.camX + e.clientX - panDrag.startX, y: panDrag.camY + e.clientY - panDrag.startY }));
 };
 const onUp = () => setPanDrag(null);
 window.addEventListener('mousemove', onMove);
 window.addEventListener('mouseup', onUp);
 return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
 }, [panDrag]);

 // Marquee box-select
 const cardsRef = useRef(cards);
 cardsRef.current = cards;
 useEffect(() => {
 if (!marquee) return;
 const onMove = (e: MouseEvent) => {
 setMarquee(m => m ? { ...m, curX: e.clientX, curY: e.clientY } : null);
 };
 const onUp = (e: MouseEvent) => {
 // Calculate selection rect in canvas coordinates
 const rect = canvasRef.current?.getBoundingClientRect();
 if (rect && marquee) {
 const cam = cameraRef.current;
 const toCanvas = (sx: number, sy: number) => ({
 x: (sx - rect.left - cam.x) / cam.z,
 y: (sy - rect.top - cam.y) / cam.z,
 });
 const p1 = toCanvas(marquee.startX, marquee.startY);
 const p2 = toCanvas(e.clientX, e.clientY);
 const selRect = {
 left: Math.min(p1.x, p2.x), top: Math.min(p1.y, p2.y),
 right: Math.max(p1.x, p2.x), bottom: Math.max(p1.y, p2.y),
 };
 // Only select if dragged a meaningful distance (> 5px)
 if (Math.abs(e.clientX - marquee.startX) > 5 || Math.abs(e.clientY - marquee.startY) > 5) {
 const hit = new Set<string>();
 for (const card of cardsRef.current) {
 const cw = card.type === 'category' ? 420 : card.type === 'article' ? 260 : 320;
 const ch = 200; // approximate card height
 const cardRight = card.x + cw;
 const cardBottom = card.y + ch;
 if (card.x < selRect.right && cardRight > selRect.left && card.y < selRect.bottom && cardBottom > selRect.top) {
 hit.add(card.id);
 }
 }
 setSelectedIds(hit);
 setActiveId(null);
 marqueeUsed.current = true;
 }
 }
 setMarquee(null);
 };
 window.addEventListener('mousemove', onMove);
 window.addEventListener('mouseup', onUp);
 return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
 }, [marquee]);

 // Delete selected cards + Undo/Redo shortcuts
 useEffect(() => {
 const onKeyDown = (e: KeyboardEvent) => {
 if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
 if (expandedCardId) return;
 // Cmd/Ctrl + Z = undo
 if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
 e.preventDefault();
 if (historyStack.current.length > 1) {
 // Pop current state to future, restore previous
 const current = historyStack.current.pop()!;
 futureStack.current.push(current);
 const prev = historyStack.current[historyStack.current.length - 1];
 isUndoRedo.current = true;
 setWorkspaces(JSON.parse(JSON.stringify(prev)));
 }
 return;
 }
 // Cmd/Ctrl + Shift + Z = redo
 if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && e.shiftKey) {
 e.preventDefault();
 if (futureStack.current.length > 0) {
 const next = futureStack.current.pop()!;
 historyStack.current.push(next);
 isUndoRedo.current = true;
 setWorkspaces(JSON.parse(JSON.stringify(next)));
 }
 return;
 }
 if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size > 0) {
 e.preventDefault();
 selectedIds.forEach(id => tombstones.current.add(id));
 setCards(prev => prev.filter(c => !selectedIds.has(c.id)));
 setSelectedIds(new Set());
 setActiveId(null);
 return;
 }
 // Cmd/Ctrl + G = create group from selected cards
 if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g' && !e.shiftKey && selectedIds.size > 0) {
 e.preventDefault();
 setCards(prev => {
 const selectedCards = prev.filter((c: any) => selectedIds.has(c.id) && c.type === 'article');
 if (selectedCards.length === 0) return prev;
 // Compute group bounds (top-left corner)
 const minX = Math.min(...selectedCards.map((c: any) => c.x));
 const minY = Math.min(...selectedCards.map((c: any) => c.y));
 const newGroup: any = {
 id: 'group-' + Date.now(),
 type: 'group',
 x: minX - 16,
 y: minY - 16,
 label: (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') + ' 组'; })(),
 };
 // Set groupId on selected cards, append new group at end
 const updated = prev.map((c: any) => {
 if (selectedIds.has(c.id) && c.type === 'article') {
 return { ...c, groupId: newGroup.id };
 }
 return c;
 });
 return [...updated, newGroup];
 });
 setSelectedIds(new Set());
 return;
 }
 };
 window.addEventListener('keydown', onKeyDown);
 return () => window.removeEventListener('keydown', onKeyDown);
 }, [selectedIds]);

 // Single document-level wheel handler: blocks browser zoom + handles canvas pan/zoom
 const wheelCb = useRef<(e: WheelEvent) => void>(() => {});
 wheelCb.current = (e: WheelEvent) => {
 const isZoom = e.ctrlKey || e.metaKey;
 const overCanvas = canvasRef.current?.contains(e.target as Node);

 // Always block browser zoom
 if (isZoom) e.preventDefault();

 // Only apply canvas transform when over canvas
 if (!overCanvas) return;

 // If over a selected card, manually scroll the card's scrollable area instead of panning
 if (!isZoom) {
 const el = e.target as HTMLElement;
 const card = el.closest('[data-card]') as HTMLElement | null;
 if (card && card.dataset.card === activeId) {
 // Find scrollable child inside card
 const scrollable = card.querySelector('.overflow-y-auto') as HTMLElement | null;
 if (scrollable && scrollable.scrollHeight > scrollable.clientHeight + 1) {
 scrollable.scrollTop += e.deltaY;
 }
 e.preventDefault();
 return;
 }
 }

 e.preventDefault();

 if (isZoom) {
 const rect = canvasRef.current!.getBoundingClientRect();
 const mx = e.clientX - rect.left;
 const my = e.clientY - rect.top;
 const factor = 1 - e.deltaY * 0.005;
 setCamera(c => {
 const nz = Math.min(Math.max(c.z * factor, 0.2), 3);
 const s = nz / c.z;
 return { x: mx - s * (mx - c.x), y: my - s * (my - c.y), z: nz };
 });
 } else {
 setCamera(c => ({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY }));
 }
 };
 useEffect(() => {
 const handler = (e: WheelEvent) => wheelCb.current(e);
 document.addEventListener('wheel', handler, { passive: false });
 return () => document.removeEventListener('wheel', handler);
 }, []);

 // ============ GENERATE → NEW CARD ============
 const getActiveArticleCard = () => {
 if (!activeId) return null;
 const c = cards.find(c => c.id === activeId);
 return c?.type === 'article' ? c : null;
 };

 const addGenCard = (sourceCard: CanvasCard, type: CanvasCard['type'], label: string): string => {
 const id = `${type}-${sourceCard.id}-${Date.now()}`;
 // Place to the right of source card, accounting for its width
 const sourceW = sourceCard.type === 'mindmap' ? 560 : sourceCard.type === 'category' ? 420 : sourceCard.type === 'article' ? 260 : 320;
 const newCard: CanvasCard = {
 id, type, label,
 x: sourceCard.x + sourceW + 30, y: sourceCard.y,
 loading: true, sourceCardId: sourceCard.id,
 };
 setCards(prev => [...prev, newCard]);
 return id;
 };

 const updateGenCard = (id: string, updates: Partial<CanvasCard>) => {
 setCards(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
 };

 const generateMindmap = async () => {
 const src = getActiveArticleCard(); if (!src) return;
 const cid = addGenCard(src, 'mindmap', '🧠 思维导图');
 try {
 const res = await api.generateMindmap({ source_type: 'article', source_id: src.article!.id });
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 if (reader) {
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 for (const line of decoder.decode(value).split('\n')) {
 if (!line.startsWith('data: ')) continue;
 try {
 const d = JSON.parse(line.slice(6));
 if (d.partial) updateGenCard(cid, { data: d.partial });
 if (d.done && d.mindmap) updateGenCard(cid, { data: d.mindmap, loading: false });
 } catch {}
 }
 }
 }
 // Ensure loading is off
 updateGenCard(cid, { loading: false });
 } catch (e: any) { updateGenCard(cid, { content: '生成失败: ' + e.message, loading: false }); }
 };

 const generateKG = async () => {
 const src = getActiveArticleCard(); if (!src) return;
 const cid = addGenCard(src, 'kg', '🔗 知识图谱');
 try {
 const res = await api.generateKG({ source_type: 'article', source_id: src.article!.id });
 updateGenCard(cid, { data: res.graph, loading: false });
 } catch (e: any) { updateGenCard(cid, { content: '生成失败: ' + e.message, loading: false }); }
 };

 const generateBlog = async () => {
 const src = getActiveArticleCard(); if (!src) return;
 const cid = addGenCard(src, 'blog', '📝 公众号文章');
 try {
 const res = await api.generateBlog({
 source_type: 'article', source_id: src.article!.id,
 style: '技术深度', tone: '专业严谨', length: '中篇2000字',
 target_platform: '微信公众号', language: 'zh',
 });
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 let text = '';
 if (reader) {
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 for (const line of decoder.decode(value).split('\n')) {
 if (line.startsWith('data: ')) {
 try { const d = JSON.parse(line.slice(6)); if (d.text) { text += d.text; updateGenCard(cid, { content: text }); } } catch {}
 }
 }
 }
 }
 updateGenCard(cid, { content: text, loading: false });
 } catch (e: any) { updateGenCard(cid, { content: '生成失败: ' + e.message, loading: false }); }
 };

 const generatePodcast = async () => {
 const src = getActiveArticleCard(); if (!src) return;
 const cid = addGenCard(src, 'podcast', '🎙️ 播客脚本');
 updateGenCard(cid, { content: '播客脚本生成功能开发中...', loading: false });
 };

 const generateSummary = async () => {
 const src = getActiveArticleCard(); if (!src) return;
 const cid = addGenCard(src, 'blog', '📋 内容总结');
 try {
 const articleContent = src.article?.content || src.article?.title || '';
 const apiBase = (typeof window !== 'undefined' ? window.location.origin : '');
 const token = localStorage.getItem('access_token');
 const res = await fetch(apiBase + '/api/v1/generate/article', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify({ model: 'gemini-3.1-flash-lite-preview', prompt: '请对以下文章进行精炼总结，提取核心观点、关键数据和重要结论。用中文输出，结构清晰，300-500字：\n\n标题：' + (src.article?.title || '') + '\n\n' + articleContent.slice(0, 6000) }),
 });
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 let text = '';
 if (reader) {
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 for (const line of decoder.decode(value).split('\n')) {
 if (line.startsWith('data: ')) {
 try { const d = JSON.parse(line.slice(6)); if (d.text) { text += d.text; updateGenCard(cid, { content: text }); } } catch {}
 }
 }
 }
 }
 updateGenCard(cid, { content: text, loading: false });
 } catch (e: any) { updateGenCard(cid, { content: '生成失败: ' + e.message, loading: false }); }
 };

 const generateSearchSummary = async () => {
 const src = getActiveArticleCard(); if (!src) return;
 const cid = addGenCard(src, 'blog', '🔍 搜索总结');
 try {
 const searchResp = await api.expandSearch({ article_ids: [src.article!.id], max_web: 6, max_archive: 4 });
 const results: any[] = searchResp?.results || [];
 const searchContext = results.map((r: any) => '## ' + (r.title || '') + '\n' + (r.content || '').slice(0, 500)).join('\n\n');
 const articleContent = src.article?.content || src.article?.title || '';
 const apiBase = (typeof window !== 'undefined' ? window.location.origin : '');
 const token = localStorage.getItem('access_token');
 const res = await fetch(apiBase + '/api/v1/generate/article', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify({ model: 'gemini-3.1-flash-lite-preview', prompt: '基于原文和搜索到的相关信息，生成一份综合总结报告。包含：1)核心内容摘要 2)相关背景补充 3)关键洞察。用中文输出，500-800字：\n\n【原文】\n标题：' + (src.article?.title || '') + '\n' + articleContent.slice(0, 4000) + '\n\n【相关搜索结果】\n' + searchContext.slice(0, 4000) }),
 });
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 let text = '';
 if (reader) {
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 for (const line of decoder.decode(value).split('\n')) {
 if (line.startsWith('data: ')) {
 try { const d = JSON.parse(line.slice(6)); if (d.text) { text += d.text; updateGenCard(cid, { content: text }); } } catch {}
 }
 }
 }
 }
 updateGenCard(cid, { content: text, loading: false });
 } catch (e: any) { updateGenCard(cid, { content: '生成失败: ' + e.message, loading: false }); }
 };

 if (loading) return null;

 const summarizeCategory = async (cardId: string) => {
 const card = cards.find(c => c.id === cardId);
 if (!card || card.type !== 'category' || !card.articles) return;
 const cid = addGenCard(card, 'blog', `📊 ${card.categoryLabel} 总结`);
 try {
 const res = await api.generateCategorySummary({
 category: card.categoryLabel || '',
 article_titles: card.articles.map(a => a.title),
 article_snippets: card.articles.slice(0, 10).map(a => a.content || a.title),
 });
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 let text = '';
 if (reader) {
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 for (const line of decoder.decode(value).split('\n')) {
 if (!line.startsWith('data: ')) continue;
 try { const d = JSON.parse(line.slice(6)); if (d.text) { text += d.text; updateGenCard(cid, { content: text }); } } catch {}
 }
 }
 }
 updateGenCard(cid, { content: text, loading: false });
 } catch (e: any) { updateGenCard(cid, { content: '生成失败: ' + e.message, loading: false }); }
 };

 const explodeCategory = async (cardId: string) => {
 const card = cards.find(c => c.id === cardId);
 if (!card || card.type !== 'category' || !card.articles) return;
 const cols = 3;
 const newCards: CanvasCard[] = [];
 for (let i = 0; i < card.articles.length; i++) {
 const a = card.articles[i];
 if (cards.some(c => c.id === a.id)) continue;
 let full = a;
 try { full = await api.getArticle(a.id); } catch {}
 const col = i % cols;
 const row = Math.floor(i / cols);
 newCards.push({
 id: full.id, type: 'article', article: full,
 x: card.x + col * 280, y: card.y + row * 160,
 });
 }
 setCards(prev => [...prev.filter(c => c.id !== cardId), ...newCards]);
 };

 const activeArticleCard = getActiveArticleCard();
 const getActiveCategoryCard = () => {
 if (!activeId) return null;
 const c = cards.find(c => c.id === activeId);
 return c?.type === 'category' ? c : null;
 };
 const activeCategoryCard = getActiveCategoryCard();
 const hasCanvas = cards.length > 0;

 const MODEL_MAP: Record<string, string> = {
 flash: 'gemini-3.1-flash-lite-preview',
 balanced: 'gemini-3-flash-preview',
 think: 'gemini-3.1-pro-preview-search',
 };

 const handleChatSubmit = async () => {
 const rawInput = chatInput.trim();
 const input = rawInput.toLowerCase();
 if (!input) return;
 setChatInput('');

 const model = MODEL_MAP[chatModel] || MODEL_MAP.balanced;

 // Get selected card context
 const articleCard = getActiveArticleCard();
 const categoryCard = getActiveCategoryCard();

 if (!articleCard && !categoryCard) {
 // Free chat — show in right panel
 setChatPanelOpen(true);
 setChatCollapsed(false);
 setChatMessages(prev => [...prev, { role: 'user', text: rawInput }]);
 setChatStreaming(true);
 let aiText = '';
 setChatMessages(prev => [...prev, { role: 'ai', text: '' }]);

 try {
 const resp = await api.generateArticle({ prompt: rawInput, context: '', model });
 const reader = resp.body?.getReader();
 if (!reader) return;
 const decoder = new TextDecoder();
 let rafPending = false;
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 const chunk = decoder.decode(value, { stream: true });
 for (const line of chunk.split('\n')) {
 if (line.startsWith('data: ')) {
 try {
 const d = JSON.parse(line.slice(6));
 if (d.text) aiText += d.text;
 } catch {}
 }
 }
 if (!rafPending) {
 rafPending = true;
 requestAnimationFrame(() => {
 setChatMessages(prev => {
 const msgs = [...prev];
 msgs[msgs.length - 1] = { role: 'ai', text: aiText };
 return msgs;
 });
 rafPending = false;
 });
 }
 }
 // Final update
 setChatMessages(prev => {
 const msgs = [...prev];
 msgs[msgs.length - 1] = { role: 'ai', text: aiText };
 return msgs;
 });
 if (!aiText) {
 setChatMessages(prev => {
 const msgs = [...prev];
 msgs[msgs.length - 1] = { role: 'ai', text: '暂无回复' };
 return msgs;
 });
 }
 } catch {
 setChatMessages(prev => {
 const msgs = [...prev];
 msgs[msgs.length - 1] = { role: 'ai', text: '抱歉，AI 暂时无法回答，请稍后再试。' };
 return msgs;
 });
 } finally {
 setChatStreaming(false);
 }
 return;
 }

 // Fire-and-forget: card generation runs in background, chat stays available
 if (articleCard) {
 if (input.includes('思维导图') || input.includes('mindmap') || input.includes('脑图')) {
 generateMindmap();
 } else if (input.includes('知识图谱') || input.includes('图谱') || input.includes('实体')) {
 generateKG();
 } else if (input.includes('公众号') || input.includes('微信') || input.includes('文章')) {
 generateBlog();
 } else if (input.includes('播客') || input.includes('podcast') || input.includes('脚本')) {
 generatePodcast();
 } else {
 // Free-form: send as custom blog with user instruction
 const src = articleCard;
 const cid = addGenCard(src, 'blog', '💬 ' + input.slice(0, 15));
 const customInstructions = chatInput.trim();
 api.generateBlog({
 source_type: 'article', source_id: src.article!.id,
 style: '技术深度', tone: '专业严谨', length: '中篇2000字',
 target_platform: '通用Markdown', language: 'zh',
 custom_instructions: customInstructions,
 }).then(async (res) => {
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 let text = '';
 if (reader) {
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 for (const line of decoder.decode(value).split('\n')) {
 if (!line.startsWith('data: ')) continue;
 try { const d = JSON.parse(line.slice(6)); if (d.text) { text += d.text; updateGenCard(cid, { content: text }); } } catch {}
 }
 }
 }
 updateGenCard(cid, { content: text, loading: false });
 }).catch((e: any) => { updateGenCard(cid, { content: '生成失败: ' + e.message, loading: false }); });
 }
 } else if (categoryCard) {
 if (input.includes('总结') || input.includes('summary') || input.includes('分析') || input.includes('概览')) {
 summarizeCategory(categoryCard.id);
 } else if (input.includes('解体') || input.includes('展开') || input.includes('拆开') || input.includes('散开')) {
 explodeCategory(categoryCard.id);
 } else {
 summarizeCategory(categoryCard.id);
 }
 }
 };

 const navTabs = [
 { href: '/', label: '全球AI动态' },
 { href: '/workspace', label: '工作区' },
 { href: '/knowledge', label: '知识库' },
 ];

 return (
 <div className="h-screen flex flex-col bg-[#f7f5f2]">
 {/* Top Nav Bar */}
 <header className="shrink-0 h-[52px] hidden bg-white border-b border-[#e5e2dc] flex items-center px-5 gap-5 z-30">
 {false && (
 <button onClick={() => setSidebarOpen(true)} className="w-7 h-7 rounded-sm flex items-center justify-center text-[#6b7280] hover:bg-[#f0eeea] hover:text-[#c75c3a] transition-colors">
 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
 </button>
 )}
 <a href="/" className="flex items-center gap-2">
 <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
 <rect width="32" height="32" rx="8" fill="url(#fg)"/>
 <path d="M9 23V9h10v3.5H13v3h5v3h-5v4.5H9z" fill="#fff" fillOpacity="0.95"/>
 <path d="M20 13l3-1.5v10L20 23v-10z" fill="#fff" fillOpacity="0.6"/>
 <defs><linearGradient id="fg" x1="0" y1="0" x2="32" y2="32"><stop stopColor="#c75c3a"/><stop offset="1" stopColor="#1a2332"/></linearGradient></defs>
 </svg>
 <span className="text-[17px] font-bold" style={{ fontFamily:"Georgia, 'Times New Roman', serif", letterSpacing: '3px', color: '#1a2332' }}>FORGE</span>
 </a>
 <nav className="flex items-center gap-1">
 {navTabs.map(t => (
 <a key={t.href} href={t.href}
 className={`px-3 py-1.5 rounded-sm text-[13px] transition-colors ${
 t.href === '/workspace' ? 'bg-[#f0eeea] text-[#1a2332] font-medium' : 'text-[#6b7280] hover:text-[#1a2332]'
 }`}>{t.label}</a>
 ))}
 </nav>
 </header>

 <div className="flex-1 flex overflow-hidden">
 {/* ============ LEFT PANEL ============ */}
 {/* Floating toolbar when sidebar collapsed */}
 {false && (
 <div className="absolute left-4 top-[60px] z-20">
 <div className="flex items-center gap-1 bg-white rounded-sm border border-[#e5e2dc] px-2 py-1.5 relative">
 {/* Logo menu button - hidden, using nav bar instead */}
 <button onClick={() => setFloatMenuOpen(p => !p)}
 className="flex items-center gap-1 px-2 py-1 rounded-sm text-[#c75c3a] hover:bg-[#fef2ec] transition-colors">
 <svg width="18" height="18" viewBox="0 0 32 32" fill="none">
 <path d="M9 23V9h10v3.5H13v3h5v3h-5v4.5H9z" fill="#c75c3a"/><path d="M20 13l3-1.5v10L20 23V13z" fill="#1a2332"/>
 </svg>
 <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M6 9l6 6 6-6"/></svg>
 </button>
 <div className="w-px h-5 bg-[#e5e2dc]" />
 <button onClick={() => setSidebarOpen(true)} className="px-2 py-1 rounded-sm text-[13px] font-medium text-[#1a2332] hover:bg-[#fef2ec] hover:text-[#c75c3a] transition-colors">
 工作台
 </button>
 <div className="w-px h-5 bg-[#e5e2dc]" />
 <button onClick={() => setSidebarOpen(true)} className="px-2 py-1 rounded-sm text-[#6b7280] hover:bg-[#fef2ec] hover:text-[#c75c3a] transition-colors">
 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></svg>
 </button>
 </div>
 {/* Dropdown menu */}
 {floatMenuOpen && (
 <>
 <div className="fixed inset-0 z-10" onClick={() => setFloatMenuOpen(false)} />
 <div className="absolute left-0 top-full mt-2 w-[200px] bg-white rounded-sm border border-[#e5e2dc] py-1.5 z-20">
 <a href="/" onClick={() => { localStorage.setItem('forge_tab', 'workspace'); }}
 className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-[#1a2332] hover:bg-[#f0eeea] transition-colors">
 <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2"><path d="M15 18l-6-6 6-6"/></svg>
 返回工作区
 </a>
 <a href="/"
 className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-[#1a2332] hover:bg-[#f0eeea] transition-colors">
 <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
 返回主页
 </a>
 <div className="h-px bg-[#e5e2dc] my-1.5" />
 <div className="px-4 py-1.5 text-[10px] text-[#9ca3af] uppercase tracking-wider">信息优先级</div>
 {['全部信息', '高优先级', '仅重要'].map((label, i) => (
 <button key={label}
 className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-[#1a2332] hover:bg-[#f0eeea] transition-colors text-left">
 <span className={`w-2 h-2 rounded-sm ${i === 0 ? 'bg-[#c75c3a]' : 'bg-transparent border border-[#e5e2dc]'}`} />
 {label}
 </button>
 ))}
 </div>
 </>
 )}
 </div>
 )}

 {/* ============ CANVAS ============ */}
 <main className="flex-1 relative overflow-hidden bg-[#fafafa] canvas-grid">
 <div ref={canvasRef}
 className={`w-full h-full overflow-hidden ${draggingOver ? 'bg-[#c75c3a]/5' : ''}`}
 style={{ cursor: panDrag ? 'grabbing' : 'default' }}
 onDragOver={onCanvasDragOver} onDragLeave={onCanvasDragLeave} onDrop={onCanvasDrop}
 onClick={onCanvasClick} onMouseDown={onCanvasMouseDown}
 onContextMenu={e => {
 e.preventDefault();
 setCtxMenu(null);
 const rect = canvasRef.current?.getBoundingClientRect();
 if (!rect) return;
 const cx = (e.clientX - rect.left - camera.x) / camera.z;
 const cy = (e.clientY - rect.top - camera.y) / camera.z;
 setCtxMenu({ x: e.clientX, y: e.clientY, cx, cy });
 }}>

 {cards.length === 0 ? (
 <div className="w-full h-full" />
 ) : (
 <div ref={canvasInnerRef} className="relative origin-top-left"
 style={{ transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.z})`, willChange: 'transform' }}>

 {/* Connection lines between source and generated cards */}
 <svg className="absolute top-0 left-0 pointer-events-none overflow-visible" style={{ width: 1, height: 1 }}>
 {cards.filter(c => c.sourceCardId).map(card => {
 const src = cards.find(s => s.id === card.sourceCardId);
 if (!src) return null;
 const srcW = src.type === 'mindmap' ? 560 : src.type === 'category' ? 420 : src.type === 'article' ? 260 : 320;
 const cardW = card.type === 'mindmap' ? 560 : card.type === 'category' ? 420 : card.type === 'article' ? 260 : 320;
 const srcH = 100;
 const cardH = 100;
 // Right edge of source → left edge of generated
 const x1 = src.x + srcW;
 const y1 = src.y + srcH / 2;
 const x2 = card.x;
 const y2 = card.y + cardH / 2;
 const dx = Math.abs(x2 - x1) * 0.4;
 return (
 <path key={`line-${card.id}`}
 d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
 fill="none" stroke="#c7c7cc" strokeWidth="1.5" strokeDasharray="6 4" />
 );
 })}
 </svg>

  {/* Group containers */}
 {cards.filter((c: any) => c.type === 'group').map((group: any) => {
 const children = cards.filter((c: any) => c.groupId === group.id);
 const childW = 260;
 const childH = 150;
 const padX = 16;
 const padY = 16;
 // Unified layout constants
 const GAP = 16;
 const stepX = childW + GAP;
 const stepY = childH + GAP;
 let frameX: number;
 let frameY: number;
 let groupW: number;
 let groupH: number;
 if (children.length === 0) {
 frameX = group.x;
 frameY = group.y;
 groupW = childW + padX * 2;
 groupH = childH + padY + padY;
 } else {
 // Derive cols from current child positions
 const xs = children.map((c: any) => c.x);
 const ys = children.map((c: any) => c.y);
 const minX = Math.min(...xs);
 const minY = Math.min(...ys);
 const maxX = Math.max(...xs);
 const derivedCols = Math.max(1, Math.round((maxX - minX) / stepX) + 1);
 const rows = Math.ceil(children.length / derivedCols);
 // Frame tightly wraps the grid
 frameX = minX - padX;
 frameY = minY - padY;
 groupW = derivedCols * childW + (derivedCols - 1) * GAP + padX * 2;
 groupH = rows * childH + (rows - 1) * GAP + padY * 2;
 }
 const startDrag = (e: any) => {
 e.stopPropagation();
 wasDragged.current = false;
 // Capture child offsets at drag start for stable group movement
 const offsets = new Map<string, { ox: number; oy: number }>();
 for (const c of cardsRef.current) {
 if ((c as any).groupId === group.id) {
 offsets.set(c.id, { ox: c.x - group.x, oy: c.y - group.y });
 }
 }
 dragInitialChildrenOffsets.current = offsets;
 setDragState({ cardId: group.id, startX: e.clientX, startY: e.clientY, cx: group.x, cy: group.y });
 setActiveId(group.id);
 };
 return (
 <div key={`group-${group.id}`}>
 {/* Drag handle: label above the frame (Figma-style) - clickable */}
 <div style={{ position: 'absolute', left: frameX, top: frameY - 28, display: 'flex', alignItems: 'center', gap: 8 }}>
 <div onMouseDown={startDrag}
 style={{
 fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif",
 fontSize: 11, fontWeight: 600, color: activeId === group.id ? '#c75c3a' : '#6b7280',
 letterSpacing: '0.02em',
 userSelect: 'none',
 padding: '3px 8px 3px 0',
 }}>
 {group.label || '\u6536\u85cf\u7684\u6587\u7ae0'}
 <span style={{ marginLeft: 8, color: '#9ca3af' }}>{children.length}</span>
 </div>
 </div>
 {/* Frame outline */}
 <div onMouseDown={startDrag}
 style={{
 position: 'absolute', left: frameX, top: frameY,
 width: groupW, height: groupH,
                                background: activeId === group.id ? 'rgba(199,92,58,0.04)' : 'transparent',
                                border: activeId === group.id ? '1.5px solid #c75c3a' : '1px solid #d0d5e0',
 }} />
 </div>
 );
 })}

 {cards.filter((c: any) => c.type !== "group").map(card => {
 const isActive = activeId === card.id;
 const isSelected = selectedIds.has(card.id);
 const w = card.type === 'mindmap' ? 560 : card.type === 'category' ? 420 : card.type === 'article' ? 260 : (card.type === 'search_result' && card.searchResults) ? 420 : 320;

 return (
 <div key={card.id} data-card={card.id}
 className={`absolute rounded-sm border bg-white select-none transition- ${
 isActive ? 'border-[#c75c3a] shadow-[#c75c3a]/10 z-20'
 : isSelected ? 'border-[#c75c3a]/40 z-10'
 : 'border-[#e5e2dc] hover:border-[#c7c7cc] '
 }`}
 style={(() => {
 const draggedNow = dragState ? cards.find((c: any) => c.id === dragState.cardId) : null;
 const isDragging = dragState?.cardId === card.id || (draggedNow?.type === "group" && (card as any).groupId === draggedNow.id);
 return {
 transform: `translate3d(${card.x}px, ${card.y}px, 0)`,
 width: w,
 height: card.type === 'article' ? 150 : undefined,
 overflow: 'visible',
 boxSizing: 'border-box',
 transition: isDragging ? 'none' : 'transform 180ms cubic-bezier(0.2, 0, 0, 1)',
 position: 'absolute' as const,
 left: 0,
 top: 0,
 willChange: 'transform',
 };
 })()}
 onMouseDown={e => onCardMouseDown(e, card)}
 onClick={e => { if (!wasDragged.current) selectCard(card.id, e); }}
 onDoubleClick={e => { e.stopPropagation(); setExpandedCardId(card.id); }}>

 {/* Floating toolbar */}
 {isActive && (card.type === 'article' || card.type === 'category') && (
 <div className="absolute -top-12 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 bg-white/95 rounded-sm shadow-black/8 border border-[#e5e2dc] px-1 py-1"
 onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
 {card.type === 'article' && <>
 <button onClick={() => { const src = getActiveArticleCard(); if (src) handleExpandSearch(src); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] text-[#1a2332] hover:bg-[#f7f5f2] transition-colors whitespace-nowrap">
 <span className="text-[14px]">🔍</span>搜索更多
 </button>
 <div className="relative">
 <button onClick={() => setSummaryMenuOpen(!summaryMenuOpen)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] text-[#1a2332] hover:bg-[#f7f5f2] transition-colors whitespace-nowrap">
 <span className="text-[14px]">📋</span>总结
 <span className="text-[8px] ml-0.5 opacity-50">▼</span>
 </button>
 {summaryMenuOpen && (
 <div className="absolute top-full left-0 mt-1 bg-white border border-[#e5e2dc] shadow-lg rounded-sm py-1 min-w-[120px] z-50">
 <button onClick={() => { setSummaryMenuOpen(false); generateSummary(); }} className="w-full text-left px-3 py-1.5 text-[12px] text-[#1a2332] hover:bg-[#f7f5f2] transition-colors whitespace-nowrap">
 📋 直接总结
 </button>
 <button onClick={() => { setSummaryMenuOpen(false); generateSearchSummary(); }} className="w-full text-left px-3 py-1.5 text-[12px] text-[#1a2332] hover:bg-[#f7f5f2] transition-colors whitespace-nowrap">
 🔍 搜索总结
 </button>
 </div>
 )}
 </div>
 <button onClick={() => generateKG()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] text-[#1a2332] hover:bg-[#f7f5f2] transition-colors whitespace-nowrap">
 <span className="text-[14px]">⬡</span>知识卡片
 </button>
 <button onClick={() => generateMindmap()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] text-[#1a2332] hover:bg-[#f7f5f2] transition-colors whitespace-nowrap">
 <span className="text-[14px]">◇</span>思维导图
 </button>
 </>}
 {card.type === 'category' && <>
 <button onClick={() => summarizeCategory(card.id)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] text-[#1a2332] hover:bg-[#f7f5f2] transition-colors whitespace-nowrap">
 <span className="text-[14px]">≡</span>总结概览
 </button>
 </>}
 <div className="w-px h-5 bg-[#e5e2dc] mx-0.5" />
 <button onClick={e => { e.stopPropagation(); removeCard(card.id); }}
 className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] text-[#ff3b30] hover:bg-[#ff3b30]/8 transition-colors whitespace-nowrap">
 <span className="text-[14px]">⊘</span>删除
 </button>
 </div>
 )}

 {/* Card content wrapper - overflow hidden to clip content while toolbar stays visible */}
 <div className={card.type === 'article' ? 'overflow-hidden h-full rounded-sm' : ''}>
 {/* Card header */}
 <div className="px-3 py-2 border-b border-[#f7f5f2] flex items-center justify-between">
 <span className={`text-[10px] px-1.5 py-px rounded-sm font-medium ${
 card.type === 'article' ? 'bg-[#c75c3a]/10 text-[#c75c3a]'
 : card.type === 'category' ? 'bg-[#c75c3a]/10 text-[#c75c3a]'
 : card.type === 'mindmap' ? 'bg-[#34c759]/10 text-[#34c759]'
 : card.type === 'kg' ? 'bg-[#5856d6]/10 text-[#5856d6]'
 : card.type === 'blog' ? 'bg-[#ff9500]/10 text-[#ff9500]'
 : card.type === 'search_result' ? 'bg-[#0a84ff]/10 text-[#0a84ff]'
 : 'bg-[#ff9500]/10 text-[#ff9500]'
 }`}>
 {card.type === 'article' ? card.article?.category
 : card.type === 'category' ? card.categoryLabel
 : card.label}
 </span>
 <div className="flex items-center gap-2">
 <button onClick={e => { e.stopPropagation(); removeCard(card.id); }}
 className="text-[#c7c7cc] hover:text-[#ff3b30] text-xs leading-none">✕</button>
 </div>
 </div>

 {/* Card body */}
 <div className={`${card.type === 'mindmap' ? 'h-[320px]' : card.type === 'category' ? 'px-3 py-2.5 max-h-[500px] overflow-y-auto' : 'px-3 py-2.5 max-h-[400px] overflow-y-auto'}`}>
 {card.type === 'article' && card.article && (
 <>
 <p className="text-[13px] leading-snug font-medium text-[#1c1c1e] line-clamp-3">{card.article.title}</p>
 <div className="flex items-center gap-2 mt-2">
 <span className="text-[10px] text-[#6b7280]">{card.article.source_id}</span>
 <span className="text-[10px] text-[#6b7280]">{timeAgo(card.article.published_at)}</span>
 <div className="ml-auto"><ScoreBar value={card.article.importance_score} /></div>
 </div>
 {card.article.tags?.length > 0 && (
 <div className="flex gap-1 mt-2 flex-wrap">
 {card.article.tags.slice(0, 3).map(t => (
 <span key={t} className="px-1.5 py-px rounded-sm text-[9px] bg-[#f7f5f2] text-[#6b7280]">{t}</span>
 ))}
 </div>
 )}
 </>
 )}

 {card.type === 'search_result' && card.searchResults && (
 <div className="space-y-0.5">
 <div className="text-[11px] text-[#6b7280] mb-2">{card.searchResults.length} 条结果</div>
 {card.searchResults.map((r, i) => (
 <div key={r.id + '-' + i}
 onClick={async (e) => {
 e.stopPropagation();
 if (r.source === 'archive' && r.id) {
 try { const full = await api.getArticle(r.id); setDetailArticle(full); return; } catch {}
 }
 setDetailSearchResult({ title: r.title, url: r.url, content: r.content, source: r.source, engine: r.engine, source_id: r.source_id });
 }}
 className="flex items-start gap-2 py-2 px-2 rounded-sm hover:bg-[#f7f5f2] transition-colors cursor-pointer border-b border-[#f7f5f2] last:border-0">
 <span className="text-[10px] text-[#c7c7cc] mt-0.5 shrink-0 w-4 text-right">{i + 1}</span>
 <div className="flex-1 min-w-0">
 <p className="text-[12px] text-[#1a2332] leading-snug line-clamp-2">{r.title}</p>
 <div className="flex items-center gap-2 mt-1">
 <span className={`text-[9px] px-1 py-px rounded-sm ${r.source === 'archive' ? 'bg-[#34c759]/10 text-[#34c759]' : 'bg-[#0a84ff]/10 text-[#0a84ff]'}`}>
 {r.source === 'archive' ? '已收录' : '全网'}
 </span>
 {r.source_id && <span className="text-[9px] text-[#6b7280]">{r.source_id}</span>}
 {r.engine && <span className="text-[9px] text-[#9ca3af]">{r.engine}</span>}
 <span className="text-[9px] text-[#c75c3a] ml-auto truncate max-w-[120px]">{r.url.replace(/^https?:\/\//, '').split('/')[0]}</span>
 </div>
 </div>
 </div>
 ))}
 </div>
 )}

 {card.type === 'search_result' && card.searchResult && !card.searchResults && (
 <>
 <div className="flex items-center gap-1 mb-1.5">
 <span className={`text-[9px] px-1.5 py-px rounded-sm font-medium ${card.searchResult.source === 'archive' ? 'bg-[#34c759]/10 text-[#34c759]' : 'bg-[#0a84ff]/10 text-[#0a84ff]'}`}>
 {card.searchResult.source === 'archive' ? '📂 已收录' : '🌐 全网'}
 </span>
 {card.searchResult.engine && (
 <span className="text-[9px] text-[#9ca3af]">{card.searchResult.engine}</span>
 )}
 </div>
 <p className="text-[13px] leading-snug font-medium text-[#1c1c1e] line-clamp-3">{card.searchResult.title}</p>
 <p className="text-[11px] leading-snug text-[#6b7280] line-clamp-3 mt-1.5">{card.searchResult.content}</p>
 {card.searchResult.url && (
 <a href={card.searchResult.url} target="_blank" rel="noopener noreferrer"
    onClick={(e) => e.stopPropagation()}
    className="text-[10px] text-[#c75c3a] hover:underline mt-1.5 inline-block truncate max-w-full">
 {card.searchResult.url.replace(/^https?:\/\//, '').slice(0, 40)}
 </a>
 )}
 </>
 )}

 {card.type === 'mindmap' && (
 card.data ? <MindmapTree data={card.data.root || card.data} onUpdate={(newData: any) => {
 const wrapped = card.data.root ? { ...card.data, root: newData } : newData;
 updateGenCard(card.id, { data: wrapped });
 }} />
 : card.loading ? <LoadingDots />
 : <p className="text-xs text-[#ff3b30] pointer-events-none">{card.content}</p>
 )}

 {card.type === 'kg' && (
 card.loading ? <LoadingDots /> :
 card.data ? (
 <div className="space-y-3">
 <div className="flex flex-wrap gap-1">
 {card.data.nodes?.map((n: any) => (
 <span key={n.id} className="px-1.5 py-0.5 rounded-sm text-[10px] border border-[#e5e2dc] text-[#1a2332]">{n.name}</span>
 ))}
 </div>
 <div className="space-y-1">
 {card.data.edges?.map((e: any, i: number) => (
 <div key={i} className="text-[10px] text-[#6b7280]">
 <span className="text-[#1c1c1e]">{e.source}</span>
 <span className="text-[#c75c3a] mx-1">→ {e.relation} →</span>
 <span className="text-[#1c1c1e]">{e.target}</span>
 </div>
 ))}
 </div>
 </div>
 ) : <p className="text-xs text-[#ff3b30] pointer-events-none">{card.content}</p>
 )}

 {(card.type === 'blog' || card.type === 'podcast') && (
 card.loading && !card.content ? <LoadingDots /> :
 card.content && card.content.includes('<h') ?
 <div className="text-[11px] leading-5 text-[#1a2332] pointer-events-none [&_h2]:text-[12px] [&_h2]:font-bold [&_h2]:my-2 [&_h3]:text-[11px] [&_h3]:font-bold [&_h3]:my-1 [&_p]:mb-1 [&_strong]:font-semibold [&_blockquote]:border-l-2 [&_blockquote]:border-[#c75c3a] [&_blockquote]:pl-2 [&_blockquote]:text-[10px] [&_blockquote]:text-[#888] [&_hr]:my-2 [&_ul]:pl-3 [&_li]:text-[10px]" dangerouslySetInnerHTML={{ __html: card.content }} /> :
 <MarkdownContent text={card.content || ''} className="text-[11px] leading-5 text-[#1a2332] pointer-events-none" />
 )}

 {card.type === 'category' && card.articles && (
 <div className="space-y-0.5">
 <div className="text-[11px] text-[#6b7280] mb-2">{card.articles.length} 篇文章</div>
 {card.articles.map((a, i) => (
 <div key={a.id}
 data-draggable-article
 draggable
 onDragStart={e => { e.stopPropagation(); onDragStart(e, a); }}
 className="flex items-start gap-2 py-1.5 px-2 rounded-sm hover:bg-[#f7f5f2] cursor-grab active:cursor-grabbing transition-colors">
 <span className="text-[10px] text-[#c7c7cc] mt-0.5 shrink-0">{i + 1}</span>
 <div className="flex-1 min-w-0">
 <p className="text-[12px] text-[#1a2332] leading-snug line-clamp-2">{a.title}</p>
 <div className="flex items-center gap-2 mt-1">
 <span className="text-[9px] text-[#6b7280]">{a.source_id}</span>
 <span className="text-[9px] text-[#6b7280]">{timeAgo(a.published_at)}</span>
 <div className="ml-auto"><ScoreBar value={a.importance_score} /></div>
 </div>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 </div>{/* end content wrapper */}
 </div>
 );
 })}

 {/* Bounding box around multi-selected cards */}
 {selectedIds.size > 1 && (() => {
 const selCards = cards.filter(c => selectedIds.has(c.id));
 if (selCards.length < 2) return null;
 const PAD = 12;
 let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
 for (const c of selCards) {
 const cw = c.type === 'category' ? 420 : c.type === 'article' ? 260 : 320;
 minX = Math.min(minX, c.x);
 minY = Math.min(minY, c.y);
 maxX = Math.max(maxX, c.x + cw);
 maxY = Math.max(maxY, c.y + 200);
 }
 return (
 <div className="absolute pointer-events-none z-30 border-2 border-dashed border-[#c75c3a]/40 rounded-sm"
 style={{ left: minX - PAD, top: minY - PAD, width: maxX - minX + PAD * 2, height: maxY - minY + PAD * 2 }}>
 <div className="absolute -top-9 left-1/2 -translate-x-1/2 flex items-center gap-2 pointer-events-auto" onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
 <div className="bg-[#c75c3a] text-white text-[11px] px-3 py-1.5 rounded-sm whitespace-nowrap font-medium">
 已选 {selCards.length} 张
 </div>
 <button onClick={() => {
 const ids = new Set(selCards.map((c: any) => c.id));
 setCards(prev => {
 const sel = prev.filter((c: any) => ids.has(c.id) && c.type === 'article');
 if (sel.length === 0) return prev;
 const minX = Math.min(...sel.map((c: any) => c.x));
 const minY = Math.min(...sel.map((c: any) => c.y));
 const newGroup: any = {
 id: 'group-' + Date.now(),
 type: 'group',
 x: minX - 16,
 y: minY - 16,
 label: (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') + ' 组'; })(),
 };
 const updated = prev.map((c: any) => ids.has(c.id) && c.type === 'article' ? { ...c, groupId: newGroup.id } : c);
 return [...updated, newGroup];
 });
 setSelectedIds(new Set());
 }} className="bg-white border border-[#e5e2dc] text-[#1a2332] text-[11px] px-3 py-1.5 rounded-sm whitespace-nowrap font-medium hover:bg-[#f7f5f2]">
 + 成组
 </button>
 <button onClick={() => {
 const ids = new Set(selCards.map((c: any) => c.id));
 ids.forEach((id: any) => tombstones.current.add(id));
 setCards(prev => prev.filter((c: any) => !ids.has(c.id)));
 setSelectedIds(new Set());
 setActiveId(null);
 }} className="bg-white border border-[#e5e2dc] text-[#ff3b30] text-[11px] px-3 py-1.5 rounded-sm whitespace-nowrap font-medium hover:bg-[#fef2ec]">
 删除
 </button>
 </div>
 </div>
 );
 })()}
 </div>
 )}

 {draggingOver && <div className="absolute inset-0 border-2 border-dashed border-[#c75c3a]/30 rounded-sm pointer-events-none z-50" />}

 {/* Marquee selection rectangle */}
 {marquee && Math.abs(marquee.curX - marquee.startX) + Math.abs(marquee.curY - marquee.startY) > 5 && (() => {
 const rect = canvasRef.current?.getBoundingClientRect();
 if (!rect) return null;
 const left = Math.min(marquee.startX, marquee.curX) - rect.left;
 const top = Math.min(marquee.startY, marquee.curY) - rect.top;
 const width = Math.abs(marquee.curX - marquee.startX);
 const height = Math.abs(marquee.curY - marquee.startY);
 return <div className="absolute border border-[#c75c3a] bg-[#c75c3a]/8 rounded-sm pointer-events-none z-50" style={{ left, top, width, height }} />;
 })()}
 </div>

 {/* ============ RIGHT CHAT BUBBLES ============ */}
 {/* Groups panel - shows current workspace's groups */}
 <div className="absolute top-3 left-4 z-[34] w-[200px] pointer-events-none">
 {(() => {
 const groups = cards.filter((c: any) => c.type === 'group');
 if (groups.length === 0) return null;
 return (
 <div className="pointer-events-auto flex flex-col gap-0.5">
 {groups.map((g: any) => {
 const kids = cards.filter((c: any) => (c as any).groupId === g.id);
 const isActive = activeId === g.id;
 return (
 <button key={g.id}
 onClick={() => {
 if (canvasRef.current) {
 const rect = canvasRef.current.getBoundingClientRect();
 setCamera({ x: rect.width / 2 - g.x - 130, y: rect.height / 2 - g.y - 75, z: 1 });
 setActiveId(g.id);
 }
 }}
 className="flex items-center justify-between px-2 py-1 transition-colors text-left"
 style={{ background: 'transparent' }}>
 <span className="text-[11px] truncate flex-1" style={{ color: isActive ? '#c75c3a' : '#9ca3af' }}>{g.label || '未命名'}</span>
 <span className="text-[10px] ml-2" style={{ color: isActive ? '#c75c3a' : '#c7c7cc' }}>{kids.length}</span>
 </button>
 );
 })}
 </div>
 );
 })()}
 </div>

 {(!chatPanelOpen || chatMessages.length === 0 || chatCollapsed) ? (
 <button className="absolute top-3 right-4 z-[35] px-3.5 py-1.5 rounded-sm transition-transform hover:scale-105"
 style={{ background: 'rgba(255,255,255,0.7)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)', boxShadow: '0 2px 12px rgba(0,0,0,0.1), inset 0 0 0 1px rgba(0,0,0,0.12)' }}
 onClick={e => { e.stopPropagation(); if (chatMessages.length > 0) { setChatCollapsed(false); setChatPanelOpen(true); } }}>
 <svg width="72" height="16" viewBox="0 0 72 16">
 <defs><linearGradient id="fcg" x1="0" y1="0" x2="72" y2="16" gradientUnits="userSpaceOnUse"><stop stopColor="#c75c3a"/><stop offset="1" stopColor="#1a2332"/></linearGradient></defs>
 <text x="0" y="13" fill="#1a2332" fontSize="13" fontWeight="700" fontFamily="Georgia, serif" letterSpacing="2">FORGE</text>
 </svg>
 </button>
 ) : (
 /* Expanded: floating bubbles */
 <div className="absolute top-3 right-4 w-[320px] max-h-[55vh] z-[35] flex flex-col gap-2.5 overflow-y-auto pointer-events-none pr-1">
 <div className="flex justify-end pointer-events-auto">
 <button onClick={e => { e.stopPropagation(); setChatCollapsed(true); }} className="w-6 h-6 rounded-sm flex items-center justify-center transition-opacity hover:opacity-70"
 style={{ background: 'rgba(255,255,255,0.5)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', color: 'rgba(0,0,0,0.3)', fontSize: 11 }}>&times;</button>
 </div>
 {chatMessages.map((msg, i) => (
 <div key={i} className="flex justify-end pointer-events-auto">
 <div className="max-w-[90%] rounded-sm px-4 py-3 text-[13px] leading-[1.75]"
 style={{
 background: msg.role === 'user' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.55)',
 backdropFilter: 'saturate(180%) blur(20px)',
 WebkitBackdropFilter: 'saturate(180%) blur(20px)',
 color: 'rgba(0,0,0,0.8)',
 boxShadow: '0 1px 6px rgba(0,0,0,0.06), inset 0 0 0 0.5px rgba(255,255,255,0.5)',
 }}>
 {msg.role === 'user' && (
 <div className="text-[11px] mb-1.5" style={{ color: 'rgba(0,0,0,0.3)' }}>你</div>
 )}
 {msg.role === 'ai' && (
 <div className="flex items-center gap-1.5 mb-1.5">
 <svg width="12" height="12" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="7" fill="url(#fp2)"/><path d="M9 23V9h10v3.5H13v3h5v3h-5v4.5H9z" fill="#fff" fillOpacity="0.95"/><defs><linearGradient id="fp2" x1="0" y1="0" x2="32" y2="32"><stop stopColor="#c75c3a"/><stop offset="1" stopColor="#1a2332"/></linearGradient></defs></svg>
 <span className="text-[11px]" style={{ color: 'rgba(0,0,0,0.3)' }}>FORGE AI</span>
 </div>
 )}
 {msg.role === 'ai' && !msg.text && chatStreaming && (
 <span style={{ color: 'rgba(0,0,0,0.35)' }}>思考中...</span>
 )}
 {msg.text && <MarkdownContent text={msg.text} className="text-[13px] leading-[1.7]" />}
 </div>
 </div>
 ))}
 <div ref={chatEndRef} />
 </div>
 )}

 {/* ============ BOTTOM CHAT BAR ============ */}
 <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 w-[680px] max-w-[80%]" onClick={e => e.stopPropagation()}>
 <div className="bg-white/90 rounded-sm shadow-black/8 border border-[#e5e2dc] px-5 pt-3 pb-3">
 <textarea
 value={chatInput}
 onChange={e => setChatInput(e.target.value)}
 onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleChatSubmit(); } }}
 rows={1}
 placeholder={activeArticleCard || activeCategoryCard
 ? '针对选中内容提问...'
 : '和 AI 聊聊，问任何关于 AI 行业的问题...'}
 className="w-full resize-none bg-transparent text-[14px] text-[#1c1c1e] placeholder-[#c7c7cc] focus:outline-none leading-6"
 style={{ minHeight: 28, maxHeight: 120 }}
 onInput={e => { const t = e.target as HTMLTextAreaElement; t.style.height = '28px'; t.style.height = t.scrollHeight + 'px'; }}
 />
 <div className="flex items-center justify-between mt-2">
 <div className="flex items-center gap-2">
 {(activeArticleCard || activeCategoryCard) && (
 <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#f7f5f2] text-[12px] text-[#1a2332]">
 ◉ {activeArticleCard ? '文章' : '分类'}
 <span className="text-[#6b7280] max-w-[120px] truncate">
 {activeArticleCard ? activeArticleCard.article?.title?.slice(0, 12) : activeCategoryCard?.categoryLabel}
 </span>
 </span>
 )}
 </div>
 <div className="flex items-center gap-2">
 <div className="flex items-center bg-[#f7f5f2] rounded-sm p-0.5">
 {([
 { id: 'flash' as const, label: '闪电', icon: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> },
 { id: 'balanced' as const, label: '均衡', icon: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18"/><path d="M5 6h14"/><path d="M3 10l4-4v6a2 2 0 0 1-4 0z"/><path d="M17 10l4-4v6a2 2 0 0 1-4 0z"/></svg> },
 { id: 'think' as const, label: '深思', icon: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/><path d="M8 12a4 4 0 0 1 8 0"/></svg> },
 ]).map(m => (
 <button key={m.id} onClick={() => setChatModel(m.id)}
 className={`flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] transition-all ${
 chatModel === m.id
 ? 'bg-white text-[#1c1c1e] font-medium'
 : 'text-[#6b7280] hover:text-[#1a2332]'
 }`}>
 {m.icon}{m.label}
 </button>
 ))}
 </div>
 <button onClick={handleChatSubmit}
 disabled={!chatInput.trim()}
 className="w-8 h-8 flex items-center justify-center rounded-sm bg-[#c75c3a] text-white hover:bg-[#0056b3] disabled:opacity-40 transition-all">
 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
 <line x1="12" y1="19" x2="12" y2="5" /><polyline points="5 12 12 5 19 12" />
 </svg>
 </button>
 </div>
 </div>
 </div>
 </div>

 {/* Zoom controls */}
 <div className="absolute bottom-5 right-5 z-30 flex items-center gap-0.5 bg-white/90 border border-[#e5e2dc] rounded-sm px-1 py-0.5"
 onClick={e => e.stopPropagation()}>
 <button onClick={() => setCamera(c => ({ ...c, z: Math.min(c.z * 1.2, 3) }))}
 className="text-[#1a2332] hover:text-[#c75c3a] px-2 py-1 text-sm">+</button>
 <button onClick={() => setCamera({ x: 0, y: 0, z: 1 })}
 className="text-[10px] text-[#6b7280] hover:text-[#c75c3a] px-1 py-1 min-w-[40px] text-center tabular-nums">
 {Math.round(camera.z * 100)}%
 </button>
 <button onClick={() => setCamera(c => ({ ...c, z: Math.max(c.z * 0.8, 0.2) }))}
 className="text-[#1a2332] hover:text-[#c75c3a] px-2 py-1 text-sm">−</button>
 </div>

 {/* ============ EXPANDED CARD OVERLAY ============ */}
 {expandedCardId && (() => {
 const card = cards.find(c => c.id === expandedCardId);
 if (!card) return null;

 // Mindmap
 if (card.type === 'mindmap' && card.data) {
 return (
 <div className="absolute inset-0 z-50 bg-white/95 flex flex-col"
 onClick={() => setExpandedCardId(null)}>
 <div className="h-12 border-b border-[#e5e2dc] flex items-center justify-between px-6 shrink-0"
 onClick={e => e.stopPropagation()}>
 <span className="text-sm font-medium text-[#1c1c1e]">{card.label || '思维导图'}</span>
 <button onClick={() => setExpandedCardId(null)}
 className="text-xs text-[#6b7280] hover:text-[#1c1c1e] px-3 py-1.5 rounded-sm border border-[#e5e2dc] hover:border-[#c7c7cc] transition-colors">
 关闭
 </button>
 </div>
 <div className="flex-1" onClick={e => e.stopPropagation()}>
 <MindmapTree data={card.data.root || card.data} />
 </div>
 </div>
 );
 }

 // Blog / KG / Category / any content card
 return <ExpandedCardOverlay card={card} onClose={() => setExpandedCardId(null)} onExpandSearch={handleExpandSearch} />;
 })()}

 {/* ============ ARTICLE DETAIL CARD ============ */}
 {detailArticle && (
 <div className="absolute top-4 right-4 w-[360px] z-40">
 <div className="max-h-[75vh] bg-white rounded-sm shadow-2xl shadow-black/10 border border-[#e5e2dc] flex flex-col">
 <div className="flex items-center justify-between px-5 py-3 border-b border-[#f7f5f2] shrink-0">
 <span className="text-[13px] font-semibold text-[#1c1c1e] truncate">{detailArticle.source_id}</span>
 <div className="flex items-center gap-3">
 {detailArticle.url && (
 <a href={detailArticle.url} target="_blank" rel="noopener noreferrer"
 className="text-[11px] text-[#c75c3a] hover:underline">原文链接 ↗</a>
 )}
 <button onClick={() => setDetailArticle(null)}
 className="text-[#c7c7cc] hover:text-[#1a2332] text-sm">✕</button>
 </div>
 </div>
 <div className="flex-1 overflow-y-auto px-5 py-4">
 <h2 className="text-[16px] font-semibold text-[#1c1c1e] leading-snug mb-3">{detailArticle.title}</h2>
 <div className="flex items-center gap-2 mb-4 flex-wrap">
 <span className="text-[11px] text-[#6b7280]">{detailArticle.source_id}</span>
 <span className="text-[11px] text-[#6b7280]">{timeAgo(detailArticle.published_at)}</span>
 {detailArticle.tags?.slice(0, 4).map(t => (
 <span key={t} className="px-1.5 py-px rounded-sm text-[9px] bg-[#f7f5f2] text-[#6b7280]">{t}</span>
 ))}
 </div>
 <div className="text-[13px] leading-7 text-[#1a2332] whitespace-pre-wrap">
 {detailArticle.content || '暂无正文内容'}
 </div>
 </div>
 </div>
 </div>
 )}
 {/* Search result detail popup */}
 {detailSearchResult && (
 <div className="absolute top-4 right-4 w-[420px] z-40">
 <div className="max-h-[75vh] bg-white rounded-sm shadow-2xl shadow-black/10 border border-[#e5e2dc] flex flex-col">
 <div className="flex items-center justify-between px-5 py-3 border-b border-[#f7f5f2] shrink-0">
 <div className="flex items-center gap-2 min-w-0">
 <span className={`text-[9px] px-1.5 py-px rounded-sm font-medium shrink-0 ${detailSearchResult.source === 'archive' ? 'bg-[#34c759]/10 text-[#34c759]' : 'bg-[#0a84ff]/10 text-[#0a84ff]'}`}>
 {detailSearchResult.source === 'archive' ? '已收录' : '全网'}
 </span>
 {detailSearchResult.engine && <span className="text-[11px] text-[#9ca3af] shrink-0">{detailSearchResult.engine}</span>}
 {detailSearchResult.source_id && <span className="text-[11px] text-[#6b7280] truncate">{detailSearchResult.source_id}</span>}
 </div>
 <div className="flex items-center gap-3 shrink-0">
 {detailSearchResult.url && (
 <a href={detailSearchResult.url} target="_blank" rel="noopener noreferrer"
 className="text-[11px] text-[#c75c3a] hover:underline">原文链接 ↗</a>
 )}
 <button onClick={() => setDetailSearchResult(null)}
 className="text-[#c7c7cc] hover:text-[#1a2332] text-sm">✕</button>
 </div>
 </div>
 <div className="flex-1 overflow-y-auto px-5 py-4">
 <h2 className="text-[16px] font-semibold text-[#1c1c1e] leading-snug mb-3">{detailSearchResult.title}</h2>
 <div className="text-[13px] leading-7 text-[#1a2332] whitespace-pre-wrap">
 {detailSearchResult.content || '暂无正文内容'}
 </div>
 </div>
 <div className="flex items-center justify-between px-5 py-3 border-t border-[#f7f5f2] shrink-0">
 <span className="text-[10px] text-[#9ca3af] truncate max-w-[250px]">{detailSearchResult.url}</span>
 {detailSearchResult.url && (
 <a href={detailSearchResult.url} target="_blank" rel="noopener noreferrer"
 className="text-[12px] text-[#c75c3a] hover:underline shrink-0 ml-2">查看原文 →</a>
 )}
 </div>
 </div>
 </div>
 )}

 {/* Context menu: new group */}
 {ctxMenu && (
 <>
 <div style={{ position: 'fixed', inset: 0, zIndex: 100 }} onClick={() => setCtxMenu(null)} onContextMenu={e => { e.preventDefault(); setCtxMenu(null); }} />
 <div style={{ position: 'fixed', left: ctxMenu.x, top: ctxMenu.y, zIndex: 101, background: '#fff', border: '1px solid #e5e2dc', boxShadow: '0 4px 16px rgba(0,0,0,0.08)', padding: '4px 0', minWidth: 160 }}>
 <button onClick={() => {
 const name = prompt('\u8f93\u5165\u7ec4\u540d', '\u65b0\u7ec4');
 if (name) {
 const newGroup: any = { id: 'group-' + Date.now(), type: 'group', x: ctxMenu.cx, y: ctxMenu.cy, label: name, isDefault: false };
 setCards(prev => [...prev, newGroup]);
 }
 setCtxMenu(null);
 }}
 style={{ width: '100%', padding: '8px 14px', border: 'none', background: 'transparent', textAlign: 'left', fontSize: 12, cursor: 'pointer', color: '#1a2332' }}
 onMouseEnter={(e: any) => e.target.style.background = '#f7f5f2'}
 onMouseLeave={(e: any) => e.target.style.background = 'transparent'}>
 + \u65b0\u5efa\u7ec4
 </button>
 </div>
 </>
 )}

 {/* Group AI generate menu */}
 {groupMenu && (
 <>
 <div style={{ position: 'fixed', inset: 0, zIndex: 100 }} onClick={() => setGroupMenu(null)} />
 <div style={{ position: 'fixed', left: groupMenu.x, top: groupMenu.y + 8, zIndex: 101, background: '#fff', border: '1px solid #e5e2dc', boxShadow: '0 4px 16px rgba(0,0,0,0.08)', padding: '4px 0', minWidth: 140 }}>
 {[
 { key: 'summary', label: '\u6458\u8981', prompt_type: 'summary' },
 { key: 'blog', label: '\u535a\u5ba2', prompt_type: 'blog' },
 { key: 'kg', label: '\u77e5\u8bc6\u56fe\u8c31', prompt_type: 'kg' },
 ].map(opt => (
 <button key={opt.key} onClick={async () => {
 const gId = groupMenu.groupId;
 setGroupMenu(null);
 const group = cards.find(c => c.id === gId);
 if (!group) return;
 const members = cards.filter((c: any) => c.groupId === gId && c.type === 'article');
 if (members.length === 0) return;
 setGroupGenerating(gId);
 try {
 // Gather titles + content
 const contents: string[] = [];
 for (const m of members) {
 contents.push(`## ${m.article?.title || ''}\n${m.article?.title || ''}`);
 }
 const merged = contents.join('\n\n').slice(0, 8000);
 let instruction = '';
 if (opt.key === 'summary') instruction = '\u57fa\u4e8e\u4ee5\u4e0b\u6587\u7ae0\u96c6\u5408\uff0c\u7528\u4e2d\u6587\u5199\u4e00\u7bc7 300-500 \u5b57\u7684\u7eb5\u89c8\u6458\u8981\uff0c\u63d0\u7ec3\u5171\u540c\u4e3b\u9898\u4e0e\u5173\u952e\u8d8b\u52bf\uff1a';
 else if (opt.key === 'blog') instruction = '\u57fa\u4e8e\u4ee5\u4e0b\u6587\u7ae0\u96c6\u5408\uff0c\u64b0\u5199\u4e00\u7bc7 800 \u5b57\u4ee5\u4e0a\u7684\u884c\u4e1a\u5206\u6790\u535a\u5ba2\uff1a';
 else if (opt.key === 'kg') instruction = '\u4ece\u4ee5\u4e0b\u6587\u7ae0\u96c6\u5408\u4e2d\u63d0\u53d6\u5b9e\u4f53\u548c\u5173\u7cfb\uff0c\u8f93\u51fa\u6587\u672c\u63cf\u8ff0\u7684\u77e5\u8bc6\u56fe\u8c31\uff1a';
 const apiBase = (typeof window !== 'undefined' ? window.location.origin : '');
 const res = await fetch(apiBase + '/api/v1/generate/article', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ model: 'gemini-3.1-flash-lite-preview', prompt: instruction + '\n\n' + merged }),
 });
 let result = '';
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 if (reader) {
 while (true) {
 const { done, value } = await reader.read();
 if (done) break;
 const chunk = decoder.decode(value);
 for (const line of chunk.split('\n')) {
 if (line.startsWith('data: ')) {
 try {
 const d = JSON.parse(line.slice(6));
 if (d.text) result += d.text;
 } catch {}
 }
 }
 }
 }
 // Add output card to canvas, right of the group
 const g: any = cards.find(c => c.id === gId);
 const childW = 260, cardsPerRow = 3, gapX = 16, padX = 28;
 const effectiveCols = Math.min(cardsPerRow, Math.max(1, members.length));
 const groupW = padX * 2 + effectiveCols * childW + (effectiveCols - 1) * gapX;
 const newCard: any = {
 id: 'gen-' + Date.now(),
 type: opt.key === 'blog' ? 'blog' : opt.key === 'kg' ? 'kg' : 'mindmap',
 x: g.x + groupW + 40,
 y: g.y,
 label: opt.label,
 content: result,
 sourceGroupId: gId,
 };
 setCards(prev => [...prev, newCard]);
 } catch (err) {
 console.error(err);
 } finally {
 setGroupGenerating(null);
 }
 }}
 style={{ width: '100%', padding: '8px 14px', border: 'none', background: 'transparent', textAlign: 'left', fontSize: 12, cursor: 'pointer', color: '#1a2332' }}
 onMouseEnter={(e: any) => e.target.style.background = '#f7f5f2'}
 onMouseLeave={(e: any) => e.target.style.background = 'transparent'}>
 {opt.label}
 </button>
 ))}
 </div>
 </>
 )}
 </main>
 </div>
 </div>
 );
}

// ============ COMPONENTS ============
function ExpandedCardOverlay({ card, onClose, onExpandSearch }: { card: any; onClose: () => void; onSave?: (content: string) => void; onExpandSearch?: (source: any) => Promise<void> | void }) {
 const [translated, setTranslated] = useState<string | null>(null);
 const [translating, setTranslating] = useState(false);
 const [copied, setCopied] = useState(false);
 const [showDownload, setShowDownload] = useState(false);
 const [editing, setEditing] = useState(false);
 const [expanding, setExpanding] = useState(false);
 const [fetchedArticle, setFetchedArticle] = useState<any>(null);
 const needsFetch = card.type === 'article' && !!card.article?.id && (!card.article?.content || card.article.content.length <= 200);
 const [contentLoading, setContentLoading] = useState(needsFetch);
 const [editContent, setEditContent] = useState(card.article?.content || card.content || '');

 useEffect(() => {
   if (!needsFetch) return;
   let cancelled = false;
   api.getArticle(card.article.id).then((full: any) => {
     if (cancelled) return;
     setFetchedArticle(full);
     if (full?.content) setEditContent(full.content);
   }).catch(() => {}).finally(() => { if (!cancelled) setContentLoading(false); });
   return () => { cancelled = true; };
 }, [card.article?.id, needsFetch]);

 const article = fetchedArticle || card.article;
 const title = article?.title || card.label || card.categoryLabel || 'article';
 const originalText = contentLoading
   ? '加载中…'
   : (article?.content || card.content || '暂无内容');
 const hasEnglish = originalText.replace(/[^a-zA-Z]/g, '').length > originalText.length * 0.3;
 const displayText = translated || originalText;

 const handleTranslate = async () => {
 if (translated) { setTranslated(null); return; }
 setTranslating(true);
 setTranslated('');
 try {
 const res = await api.translate(originalText);
 const reader = res.body?.getReader();
 const decoder = new TextDecoder();
 let buf = '';
 while (reader) {
 const { done, value } = await reader.read();
 if (done) break;
 for (const line of decoder.decode(value).split('\n')) {
 if (line.startsWith('data: ')) {
 try {
 const d = JSON.parse(line.slice(6));
 if (d.text) { buf += d.text; setTranslated(buf); }
 } catch {}
 }
 }
 }
 } catch {} finally { setTranslating(false); }
 };

 return (
 <div className="absolute inset-0 z-50 flex items-center justify-center animate-[fadeIn_0.15s_ease]" style={{ background: 'rgba(0,0,0,0.25)' }}
 onClick={onClose}>
 <div className="w-[680px] max-w-[88%] max-h-[80vh] rounded-sm flex flex-col overflow-hidden animate-[scaleIn_0.2s_ease]"
 style={{ background: 'rgba(255,255,255,0.88)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)', boxShadow: '0 8px 40px rgba(0,0,0,0.12)' }}
 onClick={e => e.stopPropagation()}>
 <div className="flex items-center justify-between px-5 py-3 shrink-0" style={{ borderBottom: '0.5px solid rgba(0,0,0,0.06)' }}>
 <div className="flex items-center gap-2 flex-1 min-w-0">
 <svg width="14" height="14" viewBox="0 0 32 32" fill="none" className="shrink-0">
 <rect width="32" height="32" rx="7" fill="url(#fex)"/>
 <path d="M9 23V9h10v3.5H13v3h5v3h-5v4.5H9z" fill="#fff" fillOpacity="0.95"/>
 <defs><linearGradient id="fex" x1="0" y1="0" x2="32" y2="32"><stop stopColor="#c75c3a"/><stop offset="1" stopColor="#1a2332"/></linearGradient></defs>
 </svg>
 <span className="text-[14px] font-semibold truncate" style={{ color: 'rgba(0,0,0,0.85)' }}>{card.article?.title || card.label || card.categoryLabel || 'AI 生成内容'}</span>
 </div>
 <div className="flex items-center gap-2 shrink-0">
 {card.type === 'article' && card.article?.id && onExpandSearch && !editing && (
 <button
   disabled={expanding}
   onClick={async () => {
     if (expanding) return;
     setExpanding(true);
     try { await onExpandSearch(card); } finally { setExpanding(false); }
   }}
   className="px-2.5 py-1 rounded-sm text-[11px] transition-colors"
   style={{ background: 'rgba(199,92,58,0.08)', color: '#c75c3a', border: '1px solid rgba(199,92,58,0.25)' }}
 >
 {expanding ? '搜索中...' : '🔍 全网拓展'}
 </button>
 )}
 {hasEnglish && !editing && (
 <button onClick={handleTranslate} className="px-2.5 py-1 rounded-sm text-[11px] transition-colors"
 style={{ background: translated ? 'rgba(52,120,246,0.1)' : 'rgba(0,0,0,0.04)', color: translated ? '#c75c3a' : 'rgba(0,0,0,0.45)' }}>
 {translating ? '翻译中...' : translated ? '查看原文' : '翻译为中文'}
 </button>
 )}
 {(card.type === 'blog' || card.type === 'podcast') && (
 <>
 <button onClick={() => {
 if (editing) {
 card.content = editContent;
 setEditing(false);
 } else {
 setEditing(true);
 setEditContent(translated || card.content || '');
 }
 }} className="px-2.5 py-1 rounded-sm text-[11px] transition-colors"
 style={{ background: editing ? 'rgba(52,120,246,0.1)' : 'rgba(0,0,0,0.04)', color: editing ? '#c75c3a' : 'rgba(0,0,0,0.45)' }}>
 {editing ? '保存' : '编辑'}
 </button>
 {editing && (
 <button onClick={() => setEditing(false)} className="px-2.5 py-1 rounded-sm text-[11px] transition-colors"
 style={{ background: 'rgba(0,0,0,0.04)', color: 'rgba(0,0,0,0.45)' }}>
 取消
 </button>
 )}
 </>
 )}
 <button onClick={onClose} className="w-6 h-6 rounded-sm flex items-center justify-center hover:opacity-70"
 style={{ background: 'rgba(0,0,0,0.06)', color: 'rgba(0,0,0,0.3)', fontSize: 12 }}>&times;</button>
 </div>
 </div>
 <div className="flex-1 overflow-y-auto px-5 py-4">
 {editing ? (
 <div
 contentEditable
 suppressContentEditableWarning
 onBlur={e => setEditContent(e.currentTarget.innerHTML)}
 onInput={e => setEditContent(e.currentTarget.innerHTML)}
 className="text-[14px] leading-[1.85] focus:outline-none min-h-[200px]"
 style={{ color: 'rgba(0,0,0,0.8)', cursor: 'text' }}
 dangerouslySetInnerHTML={{ __html: editContent }}
 />
 ) : (
 displayText.includes('<h') || displayText.includes('<p')
 ? <div className="text-[14px] leading-[1.85]" dangerouslySetInnerHTML={{ __html: displayText }} />
 : <MarkdownContent text={displayText} className="text-[14px] leading-[1.85]" />
 )}
 </div>
 {/* Action bar */}
 <div className="flex items-center justify-end gap-2 px-5 py-3 shrink-0" style={{ borderTop: '0.5px solid rgba(0,0,0,0.06)' }}>
 <button onClick={() => {
 const plain = displayText.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
 navigator.clipboard.writeText(displayText.includes('<') ? displayText : plain);
 setCopied(true); setTimeout(() => setCopied(false), 2000);
 }} className="px-3 py-1.5 rounded-sm text-[12px] flex items-center gap-1.5 transition-colors"
 style={{ background: copied ? 'rgba(52,120,246,0.1)' : 'rgba(0,0,0,0.04)', color: copied ? '#c75c3a' : 'rgba(0,0,0,0.5)' }}>
 <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
 {copied ? '已复制' : '复制'}
 </button>
 <div className="relative">
 <button onClick={() => setShowDownload(p => !p)} className="px-3 py-1.5 rounded-sm text-[12px] flex items-center gap-1.5 transition-colors"
 style={{ background: 'rgba(0,0,0,0.04)', color: 'rgba(0,0,0,0.5)' }}>
 <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
 下载
 </button>
 {showDownload && (
 <div className="absolute bottom-full right-0 mb-1 rounded-sm overflow-hidden" style={{ background: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(20px)', border: '0.5px solid rgba(0,0,0,0.08)' }}>
 {[
 { label: 'Markdown', ext: 'md', fn: () => {
 let md = displayText;
 if (md.includes('<')) {
 md = md
 .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '\n# $1\n')
 .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '\n## $1\n')
 .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '\n### $1\n')
 .replace(/<h4[^>]*>(.*?)<\/h4>/gi, '\n#### $1\n')
 .replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**')
 .replace(/<b[^>]*>(.*?)<\/b>/gi, '**$1**')
 .replace(/<em[^>]*>(.*?)<\/em>/gi, '*$1*')
 .replace(/<i[^>]*>(.*?)<\/i>/gi, '*$1*')
 .replace(/<blockquote[^>]*>(.*?)<\/blockquote>/gis, '\n> $1\n')
 .replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1')
 .replace(/<hr[^>]*\/?>/gi, '\n---\n')
 .replace(/<br\s*\/?>/gi, '\n')
 .replace(/<p[^>]*>(.*?)<\/p>/gis, '$1\n\n')
 .replace(/<ul[^>]*>|<\/ul>|<ol[^>]*>|<\/ol>/gi, '\n')
 .replace(/<[^>]+>/g, '')
 .replace(/\n{3,}/g, '\n\n')
 .trim();
 }
 const blob = new Blob([md], { type: 'text/markdown' });
 const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
 a.download = (title || 'article') + '.md'; a.click();
 }},
 { label: 'HTML (Doc)', ext: 'html', fn: () => {
 const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:-apple-system,sans-serif;max-width:700px;margin:40px auto;padding:0 20px;line-height:1.8;color:#333}h1,h2,h3{color:#1a1a1a}blockquote{border-left:3px solid #c75c3a;padding-left:14px;color:#666;margin:16px 0}</style></head><body>${displayText.includes('<') ? displayText : '<p>' + displayText.replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>') + '</p>'}</body></html>`;
 const blob = new Blob([html], { type: 'text/html' });
 const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
 a.download = (title || 'article') + '.html'; a.click();
 }},
 { label: 'PDF', ext: 'pdf', fn: () => {
 const w = window.open('', '_blank');
 if (w) {
 w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:-apple-system,sans-serif;max-width:700px;margin:40px auto;padding:0 20px;line-height:1.8;color:#333}h1,h2,h3{color:#1a1a1a}blockquote{border-left:3px solid #c75c3a;padding-left:14px;color:#666}</style></head><body>${displayText.includes('<') ? displayText : '<p>' + displayText.replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>') + '</p>'}</body></html>`);
 w.document.close();
 setTimeout(() => { w.print(); }, 500);
 }
 }},
 ].map(item => (
 <button key={item.ext} onClick={() => { item.fn(); setShowDownload(false); }}
 className="w-full px-4 py-2 text-[12px] text-left hover:bg-black/5 transition-colors flex items-center justify-between gap-4"
 style={{ color: 'rgba(0,0,0,0.7)' }}>
 <span>{item.label}</span>
 <span className="text-[10px]" style={{ color: 'rgba(0,0,0,0.3)' }}>.{item.ext}</span>
 </button>
 ))}
 </div>
 )}
 </div>
 </div>
 </div>
 </div>
 );
}

function MarkdownContent({ text, className }: { text: string; className?: string }) {
 const html = text
 .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
 .replace(/^### (.+)$/gm, '<h4 style="font-size:13px;font-weight:700;margin:12px 0 4px;color:#1c1c1e">$1</h4>')
 .replace(/^## (.+)$/gm, '<h3 style="font-size:14px;font-weight:700;margin:14px 0 6px;color:#1c1c1e">$1</h3>')
 .replace(/^# (.+)$/gm, '<h2 style="font-size:15px;font-weight:700;margin:16px 0 6px;color:#1c1c1e">$1</h2>')
 .replace(/\*\*(.+?)\*\*/g, '<strong style="font-weight:600">$1</strong>')
 .replace(/\*(.+?)\*/g, '<em>$1</em>')
 .replace(/^---$/gm, '<hr style="border:none;border-top:1px solid rgba(0,0,0,0.06);margin:10px 0"/>')
 .replace(/^- (.+)$/gm, '<li style="margin-left:16px;margin-bottom:2px;list-style:disc">$1</li>')
 .replace(/^(\d+)\. (.+)$/gm, '<li style="margin-left:16px;margin-bottom:2px;list-style:decimal">$1. $2</li>')
 .replace(/\n{2,}/g, '</p><p style="margin-bottom:6px">')
 .replace(/\n/g, '<br/>');
 return <div className={className} dangerouslySetInnerHTML={{ __html: `<p style="margin-bottom:6px">${html}</p>` }} />;
}

function LoadingDots() {
 return (
 <div className="flex items-center gap-1.5 py-2">
 <div className="w-3 h-3 border-2 border-[#c75c3a] border-t-transparent rounded-sm animate-spin" />
 <span className="text-xs text-[#6b7280]">生成中...</span>
 </div>
 );
}


function ScoreBar({ value }: { value: number }) {
 const pct = Math.round(value * 100);
 const color = value >= 0.7 ? '#34c759' : value >= 0.4 ? '#ff9500' : '#ff3b30';
 return (
 <div className="flex items-center gap-1">
 <div className="w-8 h-1 bg-[#e5e2dc] rounded-sm overflow-hidden">
 <div className="h-full rounded-sm" style={{ width: `${pct}%`, background: color }} />
 </div>
 <span className="text-[9px] text-[#6b7280]">{value.toFixed(1)}</span>
 </div>
 );
}

function timeAgo(iso: string | null) {
 if (!iso) return '';
 const diff = (Date.now() - new Date(iso).getTime()) / 1000;
 if (diff < 3600) return Math.floor(diff / 60) + 'm';
 if (diff < 86400) return Math.floor(diff / 3600) + 'h';
 return Math.floor(diff / 86400) + 'd';
}

// ============ MINDMAP (markmap) ============
function jsonToMarkdown(node: any, depth = 1): string {
 const prefix = '#'.repeat(Math.min(depth, 6));
 const text = (node.text || '').replace(/\n/g, ' ');
 let md = `${prefix} ${text}\n`;
 if (Array.isArray(node.children)) {
 for (const child of node.children) md += jsonToMarkdown(child, depth + 1);
 }
 return md;
}


// ============ XMIND-STYLE MIND MAP ============
const XM_COLORS = ['#e8504a','#f0883e','#f5c518','#4caf7d','#3b82f6','#1a2332','#ec4899','#06b6d4'];
const XM_LEVEL_GAP = [0, 80, 64, 52]; // horizontal gap between levels
const XM_NODE_H = [48, 36, 28, 24]; // node height per depth
const XM_NODE_W = [160,128,104, 88]; // node width per depth (approx, text may override)
const XM_GAP_Y = [0, 20, 14, 10]; // vertical gap between siblings

interface XMNode {
 text: string; depth: number; side: 'root'|'left'|'right';
 color: string; branchIdx: number;
 x: number; y: number; w: number; h: number;
 children: XMNode[];
}

function xmNodeW(text: string, depth: number) {
 const base = Math.min(Math.max(text.length * (depth === 0 ? 8.5 : depth === 1 ? 7.5 : 6.5) + 28, XM_NODE_W[Math.min(depth,3)]), 220);
 return base;
}
function xmNodeH(depth: number) { return XM_NODE_H[Math.min(depth, 3)]; }
function xmGapY(depth: number) { return XM_GAP_Y[Math.min(depth, 3)]; }
function xmLevelGap(depth: number) { return XM_LEVEL_GAP[Math.min(depth, 3)]; }

// Measure subtree total height
function xmSubtreeH(node: any, depth: number): number {
 const nh = xmNodeH(depth);
 if (!node.children?.length) return nh;
 const gap = xmGapY(depth + 1);
 const childTotal = node.children.reduce((s: number, c: any) => s + xmSubtreeH(c, depth + 1), 0)
 + gap * (node.children.length - 1);
 return Math.max(nh, childTotal);
}

function xmLayout(
 node: any, depth: number, side: 'left'|'right'|'root',
 cx: number, cy: number, color: string, branchIdx: number
): XMNode {
 const w = xmNodeW(node.text || '', depth);
 const h = xmNodeH(depth);
 const x = side === 'left' ? cx - w
 : side === 'right' ? cx
 : cx - w / 2;
 const y = cy - h / 2;

 const childGap = xmGapY(depth + 1);
 const children: XMNode[] = [];
 if (node.children?.length) {
 const totalH = node.children.reduce((s: number, c: any) => s + xmSubtreeH(c, depth + 1), 0)
 + childGap * (node.children.length - 1);
 let childY = cy - totalH / 2;
 const nextX = side === 'left' ? cx - w - xmLevelGap(depth + 1)
 : side === 'right' ? cx + w + xmLevelGap(depth + 1)
 : cx;
 for (const child of node.children) {
 const sh = xmSubtreeH(child, depth + 1);
 children.push(xmLayout(child, depth + 1, side === 'root' ? 'right' : side, nextX, childY + sh / 2, color, branchIdx));
 childY += sh + childGap;
 }
 }
 return { text: node.text || '', depth, side, color, branchIdx, x, y, w, h, children };
}

function buildXMindLayout(data: any): XMNode {
 const children = data.children || [];
 const half = Math.ceil(children.length / 2);
 const rightKids = children.slice(0, half);
 const leftKids = children.slice(half);

 // Measure sides
 const rootW = xmNodeW(data.text || '', 0);
 const rootH = xmNodeH(0);
 const origin = { x: 0, y: 0 };

 const layoutSide = (kids: any[], side: 'left'|'right', startColorIdx: number) => {
 const gap = xmGapY(1);
 const totalH = kids.reduce((s: any, c: any) => s + xmSubtreeH(c, 1), 0) + gap * (kids.length - 1);
 let cy = -totalH / 2;
 return kids.map((kid, i) => {
 const sh = xmSubtreeH(kid, 1);
 const color = XM_COLORS[(startColorIdx + i) % XM_COLORS.length];
 const cx = side === 'right' ? rootW / 2 + xmLevelGap(1) : -rootW / 2 - xmLevelGap(1);
 const node = xmLayout(kid, 1, side, cx, cy + sh / 2, color, startColorIdx + i);
 cy += sh + gap;
 return node;
 });
 };

 const rightNodes = layoutSide(rightKids, 'right', 0);
 const leftNodes = layoutSide(leftKids, 'left', rightKids.length);

 return {
 text: data.text || '', depth: 0, side: 'root',
 color: '#3b82f6', branchIdx: -1,
 x: -rootW / 2, y: -rootH / 2, w: rootW, h: rootH,
 children: [...rightNodes, ...leftNodes],
 };
}

// SVG edge: organic bezier from parent connector point to child connector
function XMEdge({ parent, child }: { parent: XMNode; child: XMNode }) {
 const px = child.side === 'right' ? parent.x + parent.w : parent.x;
 const py = parent.y + parent.h / 2;
 const cx = child.side === 'right' ? child.x : child.x + child.w;
 const cy = child.y + child.h / 2;
 const mx = (px + cx) / 2;
 const strokeW = child.depth === 1 ? 2.5 : 1.5;
 return <path d={`M${px},${py} C${mx},${py} ${mx},${cy} ${cx},${cy}`}
 fill="none" stroke={child.color} strokeWidth={strokeW} opacity={child.depth === 1 ? 0.9 : 0.6} />;
}

// Single node rendering
function XMNodeEl({ node, all }: { node: XMNode; all: XMNode[] }) {
 const { x, y, w, h, depth, color, text, side, children } = node;
 const isRoot = depth === 0;
 const isL1 = depth === 1;
 const fontSize = isRoot ? 14 : isL1 ? 12.5 : 11.5;

 return (
 <>
 {/* Edges to children */}
 {children.map((child, i) => (
 <XMEdge key={i} parent={node} child={child} />
 ))}
 {/* Node shape */}
 <g>
 {isRoot ? (
 <>
 <defs>
 <linearGradient id="xm-root-g" x1="0%" y1="0%" x2="100%" y2="100%">
 <stop offset="0%" stopColor="#3b82f6" />
 <stop offset="100%" stopColor="#1a2332" />
 </linearGradient>
 </defs>
 <rect x={x} y={y} width={w} height={h} rx={h/2}
 fill="url(#xm-root-g)" filter="url(#xm-)" />
 <text x={x+w/2} y={y+h/2} textAnchor="middle" dominantBaseline="middle"
 fill="#fff" fontSize={fontSize} fontWeight={700} style={{ userSelect:'none' }}>
 {text.length > 20 ? text.slice(0,19)+'…' : text}
 </text>
 </>
 ) : isL1 ? (
 <>
 <rect x={x} y={y} width={w} height={h} rx={h/2}
 fill={color} opacity={0.92} />
 <text x={x+w/2} y={y+h/2} textAnchor="middle" dominantBaseline="middle"
 fill="#fff" fontSize={fontSize} fontWeight={600} style={{ userSelect:'none' }}>
 {text.length > 16 ? text.slice(0,15)+'…' : text}
 </text>
 </>
 ) : (
 <>
 <rect x={x} y={y} width={w} height={h} rx={4}
 fill="#fff" stroke={color} strokeWidth={1} opacity={0.15} />
 {/* Colored underline */}
 <line x1={x+6} y1={y+h-1} x2={x+w-6} y2={y+h-1} stroke={color} strokeWidth={2} />
 <text x={side==='right'?x+10:x+w-10} y={y+h/2}
 textAnchor={side==='right'?'start':'end'} dominantBaseline="middle"
 fill="#1c1c1e" fontSize={fontSize} fontWeight={depth===2?500:400} style={{ userSelect:'none' }}>
 {text.length > 18 ? text.slice(0,17)+'…' : text}
 </text>
 </>
 )}
 </g>
 {/* Recurse */}
 {children.map((child, i) => <XMNodeEl key={i} node={child} all={all} />)}
 </>
 );
}

function getXMBounds(node: XMNode): { minX: number; minY: number; maxX: number; maxY: number } {
 let b = { minX: node.x, minY: node.y, maxX: node.x + node.w, maxY: node.y + node.h };
 for (const child of node.children) {
 const cb = getXMBounds(child);
 b = { minX: Math.min(b.minX, cb.minX), minY: Math.min(b.minY, cb.minY), maxX: Math.max(b.maxX, cb.maxX), maxY: Math.max(b.maxY, cb.maxY) };
 }
 return b;
}

function MindmapTree({ data }: { data: any; onUpdate?: (d: any) => void }) {
 const containerRef = useRef<HTMLDivElement>(null);
 const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
 const dragging = useRef(false);
 const lastPos = useRef({ x: 0, y: 0 });

 const root = useMemo(() => buildXMindLayout(data), [data]);
 const bounds = useMemo(() => getXMBounds(root), [root]);
 const pad = 48;

 // Auto-fit — defer with rAF so container has real dimensions
 const fit = useRef<(() => void) | null>(null);
 fit.current = () => {
 const el = containerRef.current;
 if (!el) return;
 const { width, height } = el.getBoundingClientRect();
 if (width === 0 || height === 0) return;
 const bw = bounds.maxX - bounds.minX + pad * 2;
 const bh = bounds.maxY - bounds.minY + pad * 2;
 const scale = Math.min(width / bw, height / bh, 1);
 setTransform({
 x: width / 2 - (bounds.minX + (bounds.maxX - bounds.minX) / 2) * scale,
 y: height / 2 - (bounds.minY + (bounds.maxY - bounds.minY) / 2) * scale,
 scale,
 });
 };
 useEffect(() => {
 const id = requestAnimationFrame(() => fit.current?.());
 return () => cancelAnimationFrame(id);
 }, [bounds]);

 const onWheel = (e: React.WheelEvent) => {
 e.preventDefault();
 const factor = e.deltaY < 0 ? 1.1 : 0.9;
 setTransform(t => ({ ...t, scale: Math.min(Math.max(t.scale * factor, 0.2), 3) }));
 };
 const onMouseDown = (e: React.MouseEvent) => { dragging.current = true; lastPos.current = { x: e.clientX, y: e.clientY }; };
 const onMouseMove = (e: React.MouseEvent) => {
 if (!dragging.current) return;
 const dx = e.clientX - lastPos.current.x, dy = e.clientY - lastPos.current.y;
 lastPos.current = { x: e.clientX, y: e.clientY };
 setTransform(t => ({ ...t, x: t.x + dx, y: t.y + dy }));
 };
 const onMouseUp = () => { dragging.current = false; };

 return (
 <div ref={containerRef} style={{ width:'100%', height:'100%', overflow:'hidden', cursor:'grab', background:'#fafbfd' }}
 onWheel={onWheel} onMouseDown={onMouseDown} onMouseMove={onMouseMove}
 onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
 <svg width="100%" height="100%" style={{ display:'block' }}>
 <defs>
 <filter id="xm-" x="-20%" y="-20%" width="140%" height="140%">
 <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#3b82f6" floodOpacity="0.25" />
 </filter>
 </defs>
 <g transform={`translate(${transform.x},${transform.y}) scale(${transform.scale})`}>
 <XMNodeEl node={root} all={[root]} />
 </g>
 </svg>
 </div>
 );
}
