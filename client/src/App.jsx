import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { Board } from './components/Board.jsx';
import { InboxIcon, RefreshIcon } from './components/Icons.jsx';
import { ReviewSheet } from './components/ReviewSheet.jsx';
import { RoomSheet } from './components/RoomSheet.jsx';
import { BoardSkeleton } from './components/Skeleton.jsx';
import { Toast } from './components/Toast.jsx';
import { formatHeaderDate } from './util.js';

const ORDER = ['occupied', 'dirty', 'ready'];

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'occupied', label: 'Occupied' },
  { id: 'dirty', label: 'Dirty' },
  { id: 'ready', label: 'Ready' },
];

export default function App() {
  const [board, setBoard] = useState(null);
  const [phase, setPhase] = useState('loading');
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('all');
  const [roomId, setRoomId] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const toastId = useRef(0);
  const hasBoard = useRef(false);

  const notify = useCallback((message, tone = 'ok') => {
    toastId.current += 1;
    setToast({ id: toastId.current, message, tone });
  }, []);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    try {
      const data = await api.board();
      setBoard(data);
      hasBoard.current = true;
      setPhase('ready');
      setError(null);
      setStale(false);
    } catch (err) {
      if (!hasBoard.current) {
        setError(err.message);
        setPhase('error');
      } else {
        setStale(true);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Keep a shared board fresh without anyone pulling to refresh.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    const timer = setInterval(tick, 45_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const grouped = useMemo(() => {
    if (!board) return null;
    const byStatus = { occupied: [], dirty: [], ready: [] };
    for (const room of board.rooms) byStatus[room.status]?.push(room);
    for (const list of Object.values(byStatus)) {
      list.sort(
        (a, b) =>
          Number(b.arrivingToday) - Number(a.arrivingToday) ||
          a.number.localeCompare(b.number, 'en', { numeric: true }),
      );
    }
    return byStatus;
  }, [board]);

  const openRoom = useCallback((id) => setRoomId(id), []);
  const closeRoom = useCallback(() => setRoomId(null), []);
  const closeReview = useCallback(() => setReviewOpen(false), []);
  const changed = useCallback(() => load({ silent: true }), [load]);
  const dismissToast = useCallback(() => setToast(null), []);

  const activeRoom = board?.rooms.find((room) => room.id === roomId) ?? null;
  const visibleStatuses = tab === 'all' ? ORDER : [tab];
  const total = board ? board.summary.occupied + board.summary.dirty + board.summary.ready : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <p className="eyebrow">Hotel Solenne</p>
          <h1>Housekeeping</h1>
        </div>
        <div className="topbar-side">
          <p className="today">{formatHeaderDate(board?.today)}</p>
          <button
            type="button"
            className="icon-btn"
            onClick={() => load({ silent: true })}
            aria-label="Refresh board"
            disabled={refreshing}
          >
            <RefreshIcon className={refreshing ? 'is-spinning' : undefined} />
          </button>
        </div>
      </header>

      {stale && (
        <div className="stale-bar" role="status">
          <span>Showing the last update.</span>
          <button type="button" onClick={() => load({ silent: true })}>
            Retry
          </button>
        </div>
      )}

      {board?.review.length > 0 && (
        <button type="button" className="review-banner" onClick={() => setReviewOpen(true)}>
          <span className="review-banner-icon" aria-hidden="true">
            <InboxIcon />
          </span>
          <span className="review-banner-text">
            <strong>
              {board.review.length} guest request{board.review.length === 1 ? '' : 's'}{' '}
              {board.review.length === 1 ? 'needs' : 'need'} review
            </strong>
            <span>Nothing is added until you decide.</span>
          </span>
          <span className="review-banner-cta" aria-hidden="true">
            Review
          </span>
        </button>
      )}

      {board && (
        <nav className="tabs" aria-label="Filter rooms by status">
          {TABS.map((item) => {
            const count = item.id === 'all' ? total : board.summary[item.id];
            return (
              <button
                key={item.id}
                type="button"
                className={`tab${tab === item.id ? ' is-on' : ''}`}
                onClick={() => setTab(item.id)}
                aria-pressed={tab === item.id}
              >
                {item.label}
                <span className="tab-count">{count}</span>
              </button>
            );
          })}
        </nav>
      )}

      {phase === 'loading' && <BoardSkeleton />}

      {phase === 'error' && (
        <div className="state-card" role="alert">
          <p className="eyebrow">Connection</p>
          <h2>We can&rsquo;t load the board</h2>
          <p className="muted">{error}</p>
          <button type="button" className="btn btn-primary" onClick={() => load()}>
            Try again
          </button>
        </div>
      )}

      {phase === 'ready' && grouped && (
        <Board grouped={grouped} visibleStatuses={visibleStatuses} onOpenRoom={openRoom} />
      )}

      <footer className="page-foot">
        <p>Tap a room for details, cleaning and guest requests.</p>
      </footer>

      {activeRoom && (
        <RoomSheet
          room={activeRoom}
          staff={board.staff}
          onClose={closeRoom}
          onChanged={changed}
          notify={notify}
          onOpenReview={() => setReviewOpen(true)}
        />
      )}

      {reviewOpen && board && (
        <ReviewSheet
          items={board.review}
          rooms={board.rooms}
          onClose={closeReview}
          onChanged={changed}
          notify={notify}
        />
      )}

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
