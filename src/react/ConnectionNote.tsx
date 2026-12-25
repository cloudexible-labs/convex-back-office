import { useConvexConnectionState } from "convex/react";
import { useSyncExternalStore } from "react";
import { Slow } from "./ui.js";

function onOnlineChange(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Changes show at once, so without this they would look saved. */
export function ConnectionNote() {
  const { isWebSocketConnected } = useConvexConnectionState();
  // The browser often knows sooner than the connection does.
  const isOnline = useSyncExternalStore(
    onOnlineChange,
    () => navigator.onLine,
    () => true,
  );
  if (isWebSocketConnected && isOnline) return null;
  return (
    <Slow>
      <p className="bo-connection" role="status">
        Not connected. Changes will be saved when you’re back online, so keep
        this page open.
      </p>
    </Slow>
  );
}
