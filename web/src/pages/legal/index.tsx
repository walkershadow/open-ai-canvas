import ReactMarkdown from "react-markdown";
import { Link, useLocation } from "react-router";
import privacy from "./privacy.md?raw";
import terms from "./terms.md?raw";
import "./legal.css";

export default function LegalPage() {
    const { pathname } = useLocation();
    return (
        <main className="legal-page">
            <nav aria-label="Legal navigation">
                <Link to="/">FrameIsle</Link>
                <Link to="/privacy" aria-current={pathname === "/privacy" ? "page" : undefined}>
                    Privacy Policy
                </Link>
                <Link to="/terms" aria-current={pathname === "/terms" ? "page" : undefined}>
                    Terms of Service
                </Link>
            </nav>
            <article>
                <ReactMarkdown>{pathname === "/privacy" ? privacy : terms}</ReactMarkdown>
            </article>
        </main>
    );
}
