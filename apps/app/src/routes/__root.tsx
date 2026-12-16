import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import "../styles/reset.css";
import "../styles/base.css";
import { Header } from "../features/header/header";
import { themeClass } from "../styles/theme.css";
import { Content } from "../features/content/content";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "app.cfla.tech" },
		],
	}),
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: ReactNode }) {
	return (
		<html lang="ja">
			<head>
				<HeadContent />
			</head>
			<body className={themeClass}>
				<Header />
				<main >
					<Content>
						<div>
							{children}
						</div>
					</Content>
				</main>
				<Scripts />
			</body>
		</html>
	);
}
