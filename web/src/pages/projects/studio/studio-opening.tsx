import { translate as translateStudio } from "@/i18n";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";
import "./studio-opening.css";

export function StudioOpening() {
    return (
        <section className="drama-studio-opening" role="status" aria-busy="true" aria-label={translateStudio("studioCopy.sceafc9be1eef")}>
            <header>
                <Link to="/projects" viewTransition aria-label={translateStudio("studioCopy.s8788e9474888")}>
                    <ArrowLeft aria-hidden />
                </Link>
                <span>{translateStudio("studioCopy.s4f8bd73bf479")}</span>
            </header>
            <div className="drama-opening-body" aria-hidden="true">
                <aside>
                    <i />
                    <i />
                    <i />
                </aside>
                <div>
                    <i />
                    <i />
                    <i />
                </div>
            </div>
        </section>
    );
}
