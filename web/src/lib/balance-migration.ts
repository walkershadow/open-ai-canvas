export function migrationUSD(quota: string): string {
    const value = BigInt(quota);
    const fraction = ((value % BigInt(500000)) * BigInt(2)).toString().padStart(6, "0").replace(/0+$/, "");
    return `${value / BigInt(500000)}${fraction ? `.${fraction}` : ""}`;
}
