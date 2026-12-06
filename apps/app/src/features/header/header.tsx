import { Link } from "@tanstack/react-router";
import { header, headerList, headerListItem, headerListItemLink, headerOutside, logo } from "./header.css";

const links = [
    { link: "/", title: "Home" },
    { link: "/todo", title: "Todo" },
    { link: "/status", title: "Status" },
] as const;

export function Header() {
    return (
        <header className={headerOutside}>
            <div className={header}>
                <div className={logo}>CFLA.TECH</div>
                <nav>
                    <ul className={headerList}>
                        {links.map(({ link, title }) => (
                            <li key={link} className={headerListItem}>
                                <Link to={link} className={headerListItemLink}>{title}</Link>
                            </li>
                        ))}
                    </ul>
                </nav>
            </div>
        </header>
    );
}
