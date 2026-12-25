import type { ReactNode } from "react";
import { useDocumentTitle } from "./context.js";
import { Link } from "./router.js";
import { Notice } from "./ui.js";

export function NotFound(props: { title: string; children: ReactNode }) {
  useDocumentTitle("Not found");
  return (
    <Notice title={props.title}>
      <p>{props.children}</p>
      <Link to="" className="bo-button">
        Go to the board
      </Link>
    </Notice>
  );
}
