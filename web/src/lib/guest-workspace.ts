export function isGuestWorkspacePath(pathname: string) {
    return pathname === "/" || pathname === "/create" || pathname === "/models" || pathname === "/app/models" || pathname === "/docs" || pathname.startsWith("/docs/");
}
