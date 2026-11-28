// Keep int64 amounts exact, including values above JavaScript's safe integer limit.
export function formatMicrocreditsExact(value: string): string {
    const amount = BigInt(value);
    const zero = BigInt(0);
    const scale = BigInt(1000000);
    const absolute = amount < zero ? -amount : amount;
    const fraction = (absolute % scale).toString().padStart(6, "0").replace(/0+$/, "");
    return `${amount < zero ? "-" : ""}${absolute / scale}${fraction ? `.${fraction}` : ""}`;
}
