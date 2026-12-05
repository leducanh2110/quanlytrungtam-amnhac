const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

// Older multipart uploads saved UTF-8 filename bytes as Latin-1 characters.
module.exports = function recoverUploadName(name) {
    if (typeof name !== 'string' || !/[\x80-\xff]/.test(name) || /[^\x00-\xff]/.test(name)) return name;
    try { return utf8.decode(Buffer.from(name, 'latin1')); }
    catch { return name; }
};
