const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const http = require('http');

// سيرفر صغير عشان الاستضافة السحابية متقفلش البوت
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

    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        logger: pino({ level: 'silent' }),
        browser: ["Ubuntu", "Chrome", "20.0.04"]
    });

    // طلب كود الربط برقم الموبايل لو البوت لسه مش مربوط
    if (!sock.authState.creds.registered) {
        const phoneNumber = process.env.PHONE_NUMBER; // هنحط رقمك في إعدادات الاستضافة
        if (phoneNumber) {
            setTimeout(async () => {
                let code = await sock.requestPairingCode(phoneNumber);
                code = code?.match(/.{1,4}/g)?.join("-") || code;
                console.log(`\n🔑 كود ربط الواتساب الخاص بك هو: ${code}\n`);
            }, 3000);
        } else {
            console.log('⚠️ من فضلك ضيف رقم الهاتف في متغير PHONE_NUMBER في الاستضافة');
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
        if (!msg.message || msg.key.fromMe) return;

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

