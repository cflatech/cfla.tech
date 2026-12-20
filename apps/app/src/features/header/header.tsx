import { Link } from "@tanstack/react-router";
import logoUrl from "./cflatech.svg";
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
                <img className={logo} src={logoUrl} alt="CFLA.TECH" width={144} height={18} />
                <nav>
                    <ul className={headerList}>
                        {links.map(({ link, title }) => (
                            <li key={link} className={headerListItem}>
                                <Link to={link} className={headerListItemLink}>{title}</Link>
                            </li>
                        ))}
                        <li className={headerListItem}>
                            <a href="https://news.cfla.tech/" className={headerListItemLink}>News</a>
                        </li>
                    </ul>
                </nav>
            </div>
        </header>
    );
}
