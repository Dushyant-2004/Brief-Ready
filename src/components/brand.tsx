export function Mark() {
  return (
    <svg
      width="32"
      height="34"
      viewBox="0 0 32 34"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M2 8 15 2v7L2 15zm0 10 13-6v7L2 25zm0 10 13-6v7L2 34zM18 2l12 6v7L18 9zm0 10 12 6v7l-12-6z" />
    </svg>
  );
}
export function Brand() {
  return (
    <span className="brand">
      <Mark />
      BriefReady
    </span>
  );
}
