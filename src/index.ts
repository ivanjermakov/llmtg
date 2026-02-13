import { readFile } from 'fs/promises'
import { Bot, Context } from 'grammy'
import Groq from 'groq-sdk'
import * as completions from 'groq-sdk/resources/chat/completions'
import { debug, warn } from './log'

const escapeTelegramMarkdownV2 = (str: string): string => {
    const md2Chars = /[_*\[\]\(\)~`>#+\-=|{}.!\\]/g
    return str.replace(md2Chars, '\\$&')
}

const sendPrompt = async (ctx: Context, message_thread_id: number) => {
    const chatCompletion = await groq.chat.completions.create({
        messages: thread[message_thread_id].messages,
        model: model,
        temperature: 1,
        max_completion_tokens: 2048,
        top_p: 1,
        stream: true,
        stop: null,
        response_format: { type: 'text' }
    })

    // const draft_id = Math.floor(Math.random() * 1e6)
    const draft_id = 1
    let response = ''
    for await (const completion of chatCompletion) {
        const chunk = completion.choices[0]?.delta?.content
        if (!chunk) continue
        response += chunk
    }
    debug('sending response', draft_id, response)
    thread[message_thread_id].messages.push({ role: 'assistant', content: response })
    await ctx.reply(escapeTelegramMarkdownV2(response), { parse_mode: 'MarkdownV2', message_thread_id })
}

const apiKey = process.env.LLMTG_GROQ_KEY!
const systemInstructions = (await readFile(process.env.LLMTG_GROQ_INSTRUCTIONS!)).toString().trim()
const model = 'openai/gpt-oss-120b'
const groq = new Groq({ apiKey })
const thread: Record<number, { messages: completions.ChatCompletionMessageParam[] }> = {}

const token = process.env.LLMTG_TOKEN!
const receiverId = Number.parseInt(process.env.LLMTG_RECEIVER_ID!)
let chatId = process.env.LLMTG_CHAT_ID ? Number.parseInt(process.env.LLMTG_CHAT_ID, 10) : undefined

const bot = new Bot(token)

bot.on('message', async ctx => {
    if (ctx.from?.id !== receiverId) {
        warn('unknown receiver id', ctx.from?.id)
        return
    }
    if (!chatId) {
        chatId ??= ctx.chat.id
        await ctx.reply(`chat id: ${chatId}`)
    }
    if (ctx.chat.id !== chatId) {
        warn('unknown chat id', ctx.chat.id)
        return
    }
    const message = ctx.message
    debug('message', message)
    const text = message.text
    if (!text || text.startsWith('/')) {
        return
    }
    if (message.message_thread_id) {
        thread[message.message_thread_id].messages.push({ role: 'user', content: text })
        await sendPrompt(ctx, message.message_thread_id)
    } else {
        const message_thread_id: number = (await ctx.createForumTopic(text)).message_thread_id
        debug('created thread', message_thread_id)
        await ctx.forwardMessage(chatId, { message_thread_id })
        thread[message_thread_id] = {
            messages: [
                { role: 'system', content: systemInstructions },
                { role: 'user', content: text }
            ]
        }
        await sendPrompt(ctx, message_thread_id)
    }
})
bot.start()
