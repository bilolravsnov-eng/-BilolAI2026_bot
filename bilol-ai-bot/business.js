function businessFilter(raw) {
  const names = new Set(raw.toLowerCase().split(/[\s,]+/).map(s=>s.replace(/^@/,'')).filter(Boolean));
  return async (msg, lookup) => {
    const id = msg.business_connection_id;
    if (!id || !msg.text || msg.chat?.type !== 'private' ||
        msg.from?.is_bot !== false || msg.chat.id !== msg.from.id ||
        !names.has(msg.from.username?.toLowerCase())) return false;
    const connection = await lookup(id);
    return connection.id === id && connection.is_enabled === true &&
      connection.rights?.can_reply === true && !!connection.user?.id &&
      connection.user.id !== msg.from.id;
  };
}
module.exports = {businessFilter};
