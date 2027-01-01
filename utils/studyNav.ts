type ExitStudyListener = () => void;

const listeners = new Set<ExitStudyListener>();

/** Study screen registers so header Home can leave an in-progress session. */
export function subscribeExitStudy(listener: ExitStudyListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function exitStudySession(): void {
  listeners.forEach((listener) => listener());
}
