export function BoardSkeleton() {
  return (
    <>
      <p className="sr-only" role="status">
        Loading the board
      </p>
      <div className="board" aria-hidden="true">
        {[0, 1, 2].map((column) => (
          <section className="group" key={column}>
            <div className="group-head">
              <span className="skeleton text-s skeleton-title" />
            </div>
            <div className="cards">
              {[0, 1, 2].map((card) => (
                <div className="room-card skeleton-card" key={card}>
                  <div className="room-card-top">
                    <span className="skeleton text-s skeleton-room" />
                    <span className="skeleton text-s skeleton-chip" />
                  </div>
                  <span className="skeleton text-s skeleton-line" />
                  <span className="skeleton text-s skeleton-line short" />
                  <span className="skeleton text-s skeleton-task" />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="skeleton-note">Opening the board… a cold server can take a few seconds.</p>
    </>
  );
}
