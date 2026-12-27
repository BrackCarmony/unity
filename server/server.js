var express = require("express");
const dotenv = require("dotenv");
dotenv.config();
var app = express();

const OpenAI = require('openai');
const openai = new OpenAI({ apiKey: process.env.OPENAPI});



var port = 8083;

// console.log(`spy: process.env`, process.env); // BURN

app.use(express.static(__dirname+"/../public"));

// The self-build page only ever asks for these (see getEventDescription in public/self-build/app.js; keep the
// lists in step). Anything else is refused, so nobody can run their own prompts on our OpenAI key.
const CHAT_ANIMALS = ['cat', 'bird', 'dog', 'fish', 'lizard', 'snake', 'hamster', 'gerbil', 'parrot'];
const CHAT_EVENTS = ['dream', 'breakfast', 'lunch', 'dinner', 'wedding', 'christmas', 'birthday'];
const chatPrompts = new Set(CHAT_ANIMALS.flatMap(animal =>
  CHAT_EVENTS.map(event => `You are a ${animal} describe your ${event}`)));

const CHAT_RETRY_MS = 60 * 1000;
const chatReplies = new Map(); // prompt -> promise of its reply, so each prompt is paid for once per server start
let chatPausedUntil = 0;       // after a failure, wait before calling OpenAI again

function getChatReply(prompt) {
  if (chatReplies.has(prompt)) return chatReplies.get(prompt);
  if (Date.now() < chatPausedUntil) return Promise.reject(new Error('waiting to retry after a failure'));
  const reply = openai.chat.completions.create({
    model: 'gpt-6-luna',
    reasoning_effort: 'none', // so the token cap below is all spent on the reply
    max_completion_tokens: 400,
    messages: [
      {role: 'system', content: prompt}
    ]
  }, { maxRetries: 0, timeout: 30 * 1000 })
  .then(response => response.choices[0].message.content)
  .catch(err => {
    chatReplies.delete(prompt);
    chatPausedUntil = Date.now() + CHAT_RETRY_MS;
    throw err;
  });
  chatReplies.set(prompt, reply);
  return reply;
}

app.get('/api/chat/:seed', function(req, res) {
  const prompt = req.params.seed;
  if (!chatPrompts.has(prompt)) return res.status(400).type('text').send('Unknown prompt.');
  getChatReply(prompt)
    .then(reply => res.send(reply))
    .catch(err => {
      console.error('chat failed:', err.message);
      // The page shows this text in place of the reply.
      res.status(502).type('text').send("ChatGPT isn't answering right now.");
    });
})

app.listen(port, function(){
  console.log("listening on port:", port);
})
