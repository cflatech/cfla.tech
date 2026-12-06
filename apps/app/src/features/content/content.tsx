import { ReactNode } from "react";
import { content, contentOutside } from "./content.css";

export function Content({ children }: { children: ReactNode }) {
    return (
        <div className={contentOutside}>
            <div className={content}>
                {children}
            </div>
        </div>
    );
}
