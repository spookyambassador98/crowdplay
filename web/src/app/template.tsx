/**
 * Re-mounts on every navigation, so PageMotion can bring each page in out of
 * depth. The landing page brings itself in (the button).
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="cp-page">{children}</div>;
}
