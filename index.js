const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const http = require('http');

// سيرفر صغير للاستضافة
http.createServer((req, res) => {
    res.write('Bot is Running 24/7!');
    res.end();
}).listen(process.env.PORT || 3000);

// تحميل الأوامر من فولدر commands تلقائياً
const commands = new Map();
const commandsPath = path.join(__dirname, 'commands');

if (fs.existsSync(commandsPath)) {
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
    for (const file of commandFiles) {
        try {
            const command = require(path.join(commandsPath, file));
            if (command.name && command.execute) {
                commands.set(command.name, command);
                console.log(`✅ تم تحميل الأمر: ${command.name}`);
            }
        } catch (err) {
            console.log(`❌ خطأ في ملف الأمر ${file}:`, err.message);
        }
    }
}

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        logger: pino({ level: 'silent' }),
        browser: ["Ubuntu", "Chrome", "20.0.04"]
    });

    if (!sock.authState.creds.registered) {
        const phoneNumber = (process.env.PHONE_NUMBER || '').replace(/[^0-9]/g, '');
        if (phoneNumber) {
            setTimeout(async () => {
                try {
                    let code = await sock.requestPairingCode(phoneNumber);
                    code = code?.match(/.{1,4}/g)?.join("-") || code;
                    console.log(`\n========================================`);
                    console.log(`🔑 كود ربط الواتساب الخاص بك هو: ${code}`);
                    console.log(`========================================\n`);
                } catch (e) {
                    console.log('❌ خطأ في طلب الكود:', e.message);
                }
            }, 5000);
        } else {
            console.log('⚠️ لم يتم العثور على رقم الهاتف في PHONE_NUMBER');
        }
    }

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) startBot();
        } else if (connection === 'open') {
            console.log('🚀 مبروك! البوت اشتغل ومتصل بالواتساب بنجاح!');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message) return;
        // السماح للبوت يرد على رسايلك في شاتك الشخصي للتجربة
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
        const prefix = '.';

        if (!text.startsWith(prefix)) return;

        const args = text.slice(prefix.length).trim().split(/ +/);
        const commandName = args.shift().toLowerCase();

        const command = commands.get(commandName);
        if (!command) return;

        try {
            await command.execute(sock, msg, args);
        } catch (error) {
            console.error(`خطأ في الأمر ${commandName}:`, error);
            await sock.sendMessage(msg.key.remoteJid, { text: 'حصل خطأ بسيط في الأمر ده!' });
        }
    });
}

startBot();
