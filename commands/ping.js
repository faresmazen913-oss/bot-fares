module.exports = {
    name: 'ping',
    description: 'فحص سرعة استجابة البوت',
    async execute(sock, msg, args) {
        const start = Date.now();
        const sent = await sock.sendMessage(msg.key.remoteJid, { text: 'جاري الفحص...' });
        const latency = Date.now() - start;

        await sock.sendMessage(msg.key.remoteJid, {
            text: `🏓 **بونج!**\nالبوت شغال زي الفل وسرعة الاستجابة: **${latency}ms**`
        });
    }
};
