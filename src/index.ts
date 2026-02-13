import TelegramBot, { SendBasicOptions } from 'node-telegram-bot-api'
import { exit } from 'process'
import { debug, error, warn } from './log'

type SendMessageConfig = {
    text: string
    message_thread_id?: number
} & SendBasicOptions
const sendMessage = async (config: SendMessageConfig): Promise<void> => {
    const { text } = config
    if (!chatId) throw Error('misconfigured bot: chat id not known')
    debug('sending', text)
    await bot.sendMessage(chatId, text, { parse_mode: 'MarkdownV2', ...config })
}

const token = process.env.LLMTG_TOKEN
if (!token) {
    error('no LLMTG_TOKEN')
    exit(1)
}
const receiverId = process.env.LLMTG_RECEIVER_ID ? Number.parseInt(process.env.LLMTG_RECEIVER_ID, 10) : undefined
if (!receiverId) {
    error('no LLMTG_RECEIVER_ID')
    exit(1)
}

const bot = new TelegramBot(token, { polling: true })
let chatId = process.env.LLMTG_CHAT_ID ? Number.parseInt(process.env.LLMTG_CHAT_ID, 10) : undefined

bot.on('message', async msg => {
    debug('message', msg)
    if (msg.from?.id !== receiverId) {
        warn('unknown receiver id', msg.from?.id)
        return
    }
    if (!chatId) {
        chatId ??= msg.chat.id
        await sendMessage({ text: `chat id: ${chatId}` })
    }
    if (msg.chat.id !== chatId) {
        warn('unknown chat id', msg.chat.id)
        return
    }
    const text = msg.text
    if (!text || text.startsWith('/')) {
        return
    }
    if (msg.message_thread_id) {
        const threadId = msg.message_thread_id
        sendMessage({ text: `we can chat here too ${text}`, message_thread_id: threadId })
    } else {
        const message_thread_id: number = ((await bot.createForumTopic(chatId, text)) as any).message_thread_id
        debug('created forum topic', message_thread_id)
        await bot.forwardMessage(chatId, chatId, msg.message_id, { message_thread_id } as any)
        await sendMessage({ text: `hello in topic ${text}`, message_thread_id: message_thread_id })
    }
})
