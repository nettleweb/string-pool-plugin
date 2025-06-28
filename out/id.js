export default function id(n) {
    const id_start = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ$_";
    const id_continue = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ$_";
    const baseStart = id_start.length;
    const baseContinue = id_continue.length;
    // Handle the special case for 0 directly, returning the first character from ID_START_CHARS.
    if (n === 0)
        return id_start[0];
    let idLength = 1;
    let remaining = n;
    while (true) {
        const countInCurrentLength = baseStart * Math.pow(baseContinue, idLength - 1);
        if (remaining < countInCurrentLength)
            break;
        idLength++;
        remaining -= countInCurrentLength;
    }
    const divisorForFirstChar = (idLength === 1) ? 1 : Math.pow(baseContinue, idLength - 1);
    const firstCharIndex = Math.floor(remaining / divisorForFirstChar);
    let out = "";
    out += id_start[firstCharIndex];
    remaining %= divisorForFirstChar;
    for (let i = 0; i < idLength - 1; i++) {
        out += id_continue[remaining % baseContinue];
        remaining = Math.floor(remaining / baseContinue);
    }
    return out;
}
