# テストケースと自動テストの対応

`spec/testcases/` の bot の各行（と identity の bot 接続の行）を固定している自動テストの対応表で、行の文言は spec のものが正である。

## agentLoop.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` runs nothing on an unanswered message<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` does not take a second message before the first is answered |  |
| 2 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` runs nothing on a requested call<br>`apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` runs the rest of the calls before the model when it goes on |  |
| 3 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` runs nothing on an awaiting call<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` shows the operation, its target and what would change |  |
| 4 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` runs nothing on settled calls<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` stops at the limit of model calls and goes on when told to |  |
| 5 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` runs nothing on a finished reply<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` sends a message, draws the reply and never sends the key to fog |  |
| 6 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` takes the last bot message's model, and the last pick without one<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` starts with the model of the last reply, over the one last picked<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` does not count the model it starts with as picked |  |
| 7 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` chooses none without a key of its provider, and does once there is one<br>`apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` starts nothing while no model is chosen<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` does not go on without a model |  |
| 8 | `apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > providerUnavailable<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` lets a bot that was disabled be enabled again, with its key | 開いたときにプロバイダへ問い合わせないことは `initialModelChoice` の入力の型（プロバイダのクライアントを受け取らない）が固定 |
| 9 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` chooses none without a key of its provider, and does once there is one<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` takes a key where there is none, and goes on with the conversation's model<br>`apps/web/app/components/bot/__tests__/newConversation.dom.test.tsx` asks for a model when none was ever picked<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` keeps the model that was picked when a key is registered again |  |
| 10 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` takes the last bot message's model, and the last pick without one |  |
| 11 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` stops after the 20th message's tools and starts over when told to go on<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` stops at the limit of model calls and goes on when told to |  |
| 12 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` goes on counting over an approval |  |
| 13 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` forgets the count when the page is loaded again |  |
| 14 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not count a summary |  |
| 15 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` leaves the oldest out when the summary was too long to make<br>`apps/web/app/presentation/bot/__tests__/contextWindow.test.ts` leaves out the oldest first, and the digest after the messages<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` says that older messages no longer reach the model |  |
| 16 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` stops on any other failure of the summary<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > rateLimited<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` says that a summary failed, and tries again |  |
| 17 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` covers the settled bot message before the next round |  |
| 18 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` keeps the message being answered out of the summary |  |
| 19 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` summarizes with the chosen model and without tools |  |
| 20 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` leaves the digest out, but keeps it recorded, when only the last message fits<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` says that older messages no longer reach the model |  |
| 21 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` treats a summary over the limit like one that was too long to make<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` says that older messages no longer reach the model |  |
| 22 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` summarizes and tries once more when the model finds it too long |  |
| 23 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` stops when the second try is too long as well<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` offers a new conversation when a summary cannot make room |  |
| 24 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not try again when there is nothing to leave out<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` offers a new conversation when a summary cannot make room |  |
| 25 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` tries again without the digest when a new one would reach no further<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` says that older messages no longer reach the model |  |
| 26 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not try the summary again that this model found too long<br>`apps/web/app/presentation/bot/__tests__/contextWindow.test.ts` leaves out the oldest first, and the digest after the messages<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` says that older messages no longer reach the model |  |
| 27 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` lowers the limit of that model alone |  |
| 28 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` records nothing and goes no further when it is stopped |  |
| 29 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` covers up to the message that waits for its answer |  |
| 30 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not try the summary again that this model found too long<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` offers a new conversation when a summary is too long to make, and records none |  |
| 31 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` leaves a digest that can reach no further alone, near the limit |  |
| 32 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` cuts the outputs of a last message that is too long by itself<br>`apps/web/app/presentation/bot/__tests__/contextWindow.test.ts` cuts the longest outputs of the last message to one length<br>`apps/web/app/presentation/bot/providers/__tests__/turns.test.ts` answers every call, in order, ahead of the user's next message | 切り詰めたことを添える点は `contextWindow.test.ts` と `turns.test.ts` が固定（`conversationSession.test.ts` の出力は初めから `truncated: true`） |
| 33 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` is not recorded when it holds more calls than a message can<br>`packages/core/src/domain/bot/__tests__/conversation.test.ts` takes 16 tool calls, numbered 0 to 15, and refuses 17<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > invalidResponse |  |
| 34 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` is recorded as complete when only its text was cut |  |
| 35 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` is not recorded when it was cut within its calls |  |
| 36 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not name it after a second reply |  |
| 37 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` names it right after a next message over an open first reply |  |
| 38 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` waits until an interrupted first reply has ended |  |
| 39 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` stays unnamed after a failure, until the first reply is made again |  |
| 40 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` hands the version on from write to write |  |
| 41 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` leaves the calls after the running one for later |  |
| 42 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` waits for every call before the model is called<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` passes the reason of a refusal on, or none |  |
| 43 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` goes on with the calls of an operation that was always allowed<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` asks before it allows an operation for good, and says what follows |  |
| 44 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not approve on its own what was always allowed earlier |  |
| 45 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` starts nothing while the bot is disabled<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` does not go on by itself or when told to while the bot is disabled |  |
| 46 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` refuses everything that would start another run | 動いているあいだは、本文の途中ではなく発言の記録中で止めて確かめる |
| 47 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` refuses while a summary is made, and then sends the summary |  |
| 48 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` keeps the text so far as a stopped message<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` stops the bot and offers the reply again |  |
| 49 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` goes back to the first message of the last reply |  |
| 50 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` goes to the model with its body |  |
| 51 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` goes to the model as deleted<br>`apps/web/app/presentation/bot/providers/__tests__/turns.test.ts` gives an attached memo's id, date and body, or says it was deleted |  |
| 52 | `apps/web/app/presentation/bot/__tests__/conversationStart.test.ts` finds what was made though the answer was lost: %s<br>`apps/web/app/components/bot/__tests__/newConversation.dom.test.tsx` opens the one that was made when only the answer was lost, without a reply<br>`apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` runs nothing on an unanswered message |  |
| 53 | `apps/web/app/presentation/bot/__tests__/conversationStart.test.ts` fails without asking again when nothing was made<br>`apps/web/app/components/bot/__tests__/newConversation.dom.test.tsx` keeps the text when it could not be made |  |
| 54 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` shows what another screen changed and stops |  |
| 55 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` tells that the conversation is gone<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` leads to the list when the conversation is gone |  |
| 56 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not run a call twice when its answer was lost |  |
| 57 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` does not record a reply again after a server failure |  |
| 58 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` throws the text away when the screen is left<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` records nothing of a reply that was left behind |  |
| 59 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` tells when the reply wrote something that stays<br>`apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` goes back to the first message of the last reply<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` asks before it makes a reply again that wrote something |  |
| 60 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` goes back to the first message of the last reply<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` makes a reply again, asking first only when writes stay behind |  |
| 61 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` settles a lost message by reading again (recorded: true)<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` sends a message, draws the reply and never sends the key to fog |  |
| 62 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` settles a lost message by reading again (recorded: false)<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` keeps a text that was not saved, and sends it again |  |
| 63 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` settles a lost edit by reading again |  |
| 64 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` writes nothing for the name it already has |  |
| 65 | `apps/web/app/presentation/bot/__tests__/conversationSession.test.ts` fails for the name it had once another screen changed the name, and shows that |  |
| 66 | `apps/web/app/components/bot/__tests__/botRoutes.dom.test.tsx` to a screen that is shown is not opened over it, and the bot does nothing<br>`apps/web/app/components/bot/__tests__/botRoutes.dom.test.tsx` is opened once they are back, answered before that, and waits for them |  |
| 67 | `apps/web/app/components/bot/__tests__/botRoutes.dom.test.tsx` waits for them when it is opened later |  |

## apiKey.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `apps/web/app/presentation/bot/__tests__/keyRegistration.test.ts` stores nothing without consent, and asks the provider nothing<br>`apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` keeps nothing without consent |  |
| 2 | `apps/web/app/presentation/bot/__tests__/keyRegistration.test.ts` refuses a blank key: %j<br>`apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` registers a key, enables the bot and opens a new conversation |  |
| 3 | `apps/web/app/presentation/bot/__tests__/keyRegistration.test.ts` stores the key with the consent, and does not ask again for the next one |  |
| 4 | `apps/web/app/presentation/bot/__tests__/keyRegistration.test.ts` stores nothing when the provider answers %j<br>`apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` does not enable the bot for a key the provider refuses |  |
| 5 | `apps/web/app/presentation/bot/__tests__/keyRegistration.test.ts` stores nothing when the provider answers %j<br>`apps/web/app/presentation/bot/__tests__/modelFamilies.test.ts` %s %s is not among them<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` says that a key reaches no model a conversation can use |  |
| 6 | `apps/web/app/presentation/bot/__tests__/keyRegistration.test.ts` offers only the models on the list<br>`apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` registers a key, enables the bot and opens a new conversation<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` asks for a model when the last one is not offered any more |  |
| 7 | `apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` does only what is left when enabling fails: the key is kept |  |
| 8 | `apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` does not enable the bot for a key the provider refuses |  |
| 9 | `apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` keeps the chosen model when its provider does not answer for the key |  |
| 10 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` keeps one key and its consent for a user and a provider |  |
| 11 | `apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` finds out that the bot was disabled elsewhere when it is refused<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` keeps the key when the session has ended | パスワードのリセットはセッションの失効として画面に届く。キーを消す経路はログアウトだけ（`LogoutButton` が呼ぶ `clearUser`） |
| 12 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` clears every key of one user and of no other<br>`apps/web/app/components/settings/__tests__/logoutButton.dom.test.tsx` takes this user's keys and model away before the server answers, and nobody else's |  |
| 13 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` keeps the last pick by user and forgets it on clearUser<br>`apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` forgets the pick and the keys together on logging out<br>`apps/web/app/components/settings/__tests__/logoutButton.dom.test.tsx` takes this user's keys and model away before the server answers, and nobody else's |  |
| 14 | `apps/web/app/presentation/bot/__tests__/browserStores.dom.test.ts` does not answer with another user's key |  |
| 15 | `apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` sends a message, draws the reply and never sends the key to fog<br>`apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` registers a key, enables the bot and opens a new conversation |  |
| 16 | `apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` asks the model list why, when the browser may not read a failure<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > invalidKey |  |
| 17 | `apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` calls an unreadable failure the network's when the model list answers<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > network |  |
| 18 | `apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` anthropic > reads as invalidKey a refusal with status 403<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > invalidKey |  |
| 19 | `apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` anthropic > reads as providerUnavailable a refusal with status 404<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > providerUnavailable |  |
| 20 | `apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` fails a turn that ends in a refusal<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` what stopped the bot > invalidResponse<br>`apps/web/app/components/bot/__tests__/conversation.dom.test.tsx` records nothing of a reply that failed midway |  |
| 21 | `apps/web/app/presentation/bot/providers/__tests__/turns.test.ts` opens with the digest and then the mark of what was left out |  |
| 22 | `apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` sends neither tools nor calls when it is offered none<br>`apps/web/app/presentation/bot/providers/__tests__/turns.test.ts` sends calls and results as text when no tool is offered |  |
| 23 | `apps/web/app/presentation/bot/providers/__tests__/turns.test.ts` answers every call, in order, ahead of the user's next message<br>`apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` anthropic requests > carries the conversation, its results and the tools |  |
| 24 | `apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` asks for direct browser access on every request |  |
| 25 | `apps/web/app/presentation/__tests__/connectPolicy.test.ts` lets a page connect to fog and every registered provider, and nowhere else<br>`apps/web/app/__tests__/server.cloudflare.test.ts` holds the page at %s to the connect policy<br>`apps/web/app/presentation/bot/providers/__tests__/providerClients.test.ts` sends the key in a header alone, to the origin the CSP allows | ほかのオリジンへの fetch をブラウザが拒否することは未固定 |

## appendAssistantMessage.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > records the tool calls and runs none |  |
| 2 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > records a message that was stopped |  |
| 3 | `packages/core/src/application/bot/__tests__/assistantMessageBody.test.ts` takes a stopped message only without calls | 何も書かれないことは型（`AssistantMessageBodyDto` の stopped に `toolCalls` が無い）と、RPC の前に検査する順が固定 |
| 4 | `packages/core/src/application/bot/__tests__/assistantMessageBody.test.ts` refuses the whole message for the unknown operation "hard_delete_trash_item" | 何も書かれないことは、RPC の前に検査する順が固定 |
| 5 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > fails only the call whose input misses its schema<br>`packages/core/src/application/bot/__tests__/assistantMessageBody.test.ts` marks each call with whether its input fits the operation |  |
| 6 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > waits for the calls of the message before it |  |
| 7 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > goes on once every call has ended |  |
| 8 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > does not follow a complete message of the bot |  |
| 9 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > refuses a message with too many calls |  |
| 10 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > refuses a provider that is not supported |  |
| 11 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > takes any model name the browser gives |  |
| 12 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > answers a stale screen with the conflict |  |
| 13 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendAssistantMessage > needs the bot connection to record a %s message |  |

## appendUserMessage.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > adds the message after the bot's |  |
| 2 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > cancels what the last bot message left open | T2 が実行されないことは状態 `cancelled` だけで確かめる（メモを見るのは T1 だけ） |
| 3 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > goes on after a message that was stopped |  |
| 4 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > answers a stale screen with the conflict |  |
| 5 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > does not follow a message the bot has not answered |  |
| 6 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > needs the bot connection |  |
| 7 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > refuses a text that is blank |  |
| 8 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > refuses a text that is too long |  |
| 9 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > does not find a conversation that is gone |  |

## applyGeneratedTitle.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` applyGeneratedTitle > names a conversation that has no title |  |
| 2 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` applyGeneratedTitle > leaves the title the user gave |  |
| 3 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` applyGeneratedTitle > refuses a title of several lines<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > shows the head of the first and of the latest message<br>`apps/web/app/components/bot/__tests__/conversationList.dom.test.tsx` are listed by day, with their names and last words |  |
| 4 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` applyGeneratedTitle > answers a stale screen with the conflict |  |
| 5 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` applyGeneratedTitle > needs the bot connection |  |

## approveBotToolCall.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` runs the call that awaited approval |  |
| 2 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` adds the operation to what the conversation always allows |  |
| 3 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` does not count an operation that was always allowed already |  |
| 4 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` fails the call when the person changed its target meanwhile |  |
| 5 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` fails an update of a topic that the call before it wrote to |  |
| 6 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` fails the second of two updates of the same memo, always allowed or not |  |
| 7 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` throws the operation's not-found and keeps nothing of the approval |  |
| 8 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` refuses a call nobody has been asked about |  |
| 9 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` fails an operation that has left the catalogue and does not allow its name |  |
| 10 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` answers a stale screen with the conflict |  |
| 11 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` replays a call that has run |  |
| 12 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` keeps nothing when the record cannot be saved |  |
| 13 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` waits out a revocation and writes as the connection that is active then |  |
| 14 | `packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` keeps the always-allow of a call whose input no longer fits |  |

## changeApprovalMode.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeApprovalMode > makes the row on the first change, bot enabled or not |  |
| 2 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeApprovalMode > moves on by one version, for the same mode too, and leaves the prompt |  |
| 3 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeApprovalMode > moves on by one version, for the same mode too, and leaves the prompt |  |
| 4 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeApprovalMode > answers a stale screen with the conflict |  |
| 5 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeApprovalMode > refuses a mode it does not know |  |

## changeSystemPrompt.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeSystemPrompt > keeps the revision the text was made from, and the mode |  |
| 2 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeSystemPrompt > takes the same text again for having seen the new guidance |  |
| 3 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeSystemPrompt > refuses a text that is blank |  |
| 4 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeSystemPrompt > refuses a text that is too long |  |
| 5 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` changeSystemPrompt > answers a stale screen with the conflict |  |

## compactConversation.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` compactConversation > records the digest and keeps the messages |  |
| 2 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` compactConversation > holds one digest, which only moves forward |  |
| 3 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` compactConversation > holds one digest, which only moves forward |  |
| 4 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` compactConversation > covers no call that is still open |  |
| 5 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` compactConversation > answers a stale screen with the conflict |  |
| 6 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` compactConversation > refuses a blank digest |  |
| 7 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` compactConversation > needs the bot connection |  |

## deleteConversation.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` deleteConversation > takes everything of the conversation and nothing of fog |  |
| 2 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` deleteConversation > deletes while the bot is disabled |  |
| 3 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` deleteConversation > does not find a conversation that is gone |  |
| 4 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` deleteConversation > writes no row, so it goes through when nothing else can be written |  |

## editUserMessage.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > takes the place of the message and of all that follows |  |
| 2 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > discards a digest that covered what went away |  |
| 3 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > leaves what the bot wrote to fog |  |
| 4 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > hands the attachment on to the first message's replacement |  |
| 5 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > edits no message of the bot |  |
| 6 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > answers a stale screen with the conflict |  |
| 7 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > removes nothing for a text that is blank |  |
| 8 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > removes nothing for a text that is too long |  |
| 9 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` editUserMessage > needs the bot connection |  |

## executeBotToolCall.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` runs a read without an approval and records its output |  |
| 2 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` leaves a write awaiting approval and does not run it |  |
| 3 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` asks only for the delete under askDeletesOnly |  |
| 4 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` moves the target to the trash under neverAsk, and arms the purge in the same scope |  |
| 5 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` keeps an always-allowed operation to its operation and its conversation |  |
| 6 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` reads the mode as it is when the call runs |  |
| 7 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` replays a call that awaits approval even after the mode stops asking |  |
| 8 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` writes as the bot connection, named after the message's model<br>`packages/core/src/domain/bot/__tests__/service.test.ts` acts as the bot connection, named after the message's provider and model |  |
| 9 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` throws an operation's own failure and leaves neither its writes nor a record |  |
| 10 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` rolls the operation back when its record cannot be saved, and runs once on a retry |  |
| 11 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` answers a stale screen with the conflict, not with the recorded result |  |
| 12 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` replays a completed call without running it again |  |
| 13 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` cuts an output that is over the size limit on a code point |  |
| 14 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` runs nothing once the bot connection is revoked |  |
| 15 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` does not find a tool call of another conversation |  |
| 16 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` fails a call whose operation has left the catalogue |  |
| 17 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` fails a call whose recorded input no longer fits its schema |  |
| 18 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` does not ask for an approval of an input that no longer fits |  |
| 19 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` throws the operation's not-found instead of asking about a trashed target |  |

## getBotSettings.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` getBotSettings > answers the defaults and makes no row |  |
| 2 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` getBotSettings > says whether the bot is enabled now |  |
| 3 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` getBotSettings > shows the guidance a custom prompt was made from once it has moved on |  |
| 4 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` getBotSettings > reports no update of the guidance the prompt was made from |  |
| 5 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` getBotSettings > lets the default prompt follow the guidance |  |

## getConversation.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > hands back all it takes to go on from an approval |  |
| 2 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > reads what an awaiting call refers to as it is now |  |
| 3 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > shows no referenced item of an operation that has left the catalogue |  |
| 4 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > keeps every message beside the digest |  |
| 5 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > pages back from the latest message, and still heads the page with the first |  |
| 6 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > leaves out an always-allowed operation that has left the catalogue |  |
| 7 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > pages back from the latest message, and still heads the page with the first |  |
| 8 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > keeps the provider and the model of each message |  |
| 9 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > loses the attached memo to the trash and gets it back |  |
| 10 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > keeps the copies of a memo that was deleted for good |  |
| 11 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > reads while the bot is disabled |  |
| 12 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` deleteConversation > takes everything of the conversation and nothing of fog<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > makes room by dropping the conversation that was updated longest ago |  |
| 13 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > keeps a provider and an operation that are no longer known |  |

## listConversations.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > orders by the last update, newest first |  |
| 2 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > counts a tool call and a new title as updates |  |
| 3 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > shows the head of the first and of the latest message |  |
| 4 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > shows the head of the first and of the latest message<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > has no head to show for a message of tool calls alone<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > orders by the last update, newest first |  |
| 5 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > answers no conversation with an empty page |  |
| 6 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > goes on from its cursor |  |
| 7 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > lists while the bot is disabled |  |

## recordToolCallFailure.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` fails a requested call |  |
| 2 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` keeps the always-allow of the approval that failed |  |
| 3 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` needs the bot connection |  |
| 4 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` records what the operation refused and keeps nothing it wrote |  |
| 5 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` fails a call on a trashed memo without asking |  |
| 6 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` fails an approval whose memo went to the trash meanwhile |  |
| 7 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` hands on a refusal of the approval itself |  |
| 8 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` hands on a race lost inside the operation |  |
| 9 | `packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` hands on a fault of the storage, and the call can run again |  |
| 10 | `packages/core/src/application/bot/__tests__/classifyToolCallFailure.test.ts` shares no code between the bot and the AI operations |  |

## rejectBotToolCall.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` records the reason and leaves the target alone |  |
| 2 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` takes a blank reason for none |  |
| 3 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` refuses a reason that is too long |  |
| 4 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` rejects an operation that has left the catalogue |  |
| 5 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` refuses a call nobody has been asked about |  |
| 6 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` answers a stale screen with the conflict after another approved |  |
| 7 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` replays a call that has run |  |
| 8 | `packages/core/src/application/bot/__tests__/rejectBotToolCall.integration.test.ts` needs the bot connection |  |

## renameConversation.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > names a conversation and names it again<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > renames while the bot is disabled |  |
| 2 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > names a conversation and names it again |  |
| 3 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > renames while the bot is disabled |  |
| 4 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > answers a stale screen with the conflict |  |
| 5 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > refuses a title that is blank |  |
| 6 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > refuses a title that is too long |  |

## resetSystemPrompt.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` resetSystemPrompt > goes back to the guidance as it is now |  |
| 2 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` resetSystemPrompt > moves on by one version for a prompt that was the default |  |
| 3 | `packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` resetSystemPrompt > answers a stale screen with the conflict |  |

## rewindConversation.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` rewindConversation > drops the message, and the bot answers again in its place |  |
| 2 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` rewindConversation > with a digest through 2, discards it: false |  |
| 3 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` rewindConversation > drops the open calls without settling them |  |
| 4 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` rewindConversation > rewinds to no message of the user |  |
| 5 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` rewindConversation > answers a stale screen with the conflict |  |
| 6 | `packages/core/src/application/bot/__tests__/messages.integration.test.ts` rewindConversation > needs the bot connection |  |

## startConversation.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > makes a conversation of its first message |  |
| 2 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > attaches a memo to the first message |  |
| 3 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > does not attach a memo that is in the trash or cannot exist |  |
| 4 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > makes room by dropping the conversation that was updated longest ago |  |
| 5 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > drops nothing when the new conversation is refused |  |
| 6 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > drops nothing when the new conversation is refused |  |
| 7 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > refuses a first message that is blank |  |
| 8 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > refuses a first message that is too long |  |
| 9 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > does not show in the search |  |

## enableBot.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 1 | `packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` enableBot adds the bot's connection beside the external ones, once however often it is pressed<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > makes a conversation of its first message |  |
| 2 | `packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` enableBot adds the bot's connection beside the external ones, once however often it is pressed<br>`packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` the store itself refuses a second active bot connection |  |
| 3 | `packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` a revoked bot connection stays revoked, and enableBot makes a new one<br>`packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` waits out a revocation and writes as the connection that is active then |  |

## executePasswordReset.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 25 | `packages/core/src/application/identity/__tests__/passwordReset.integration.test.ts` issues one token and one event per window, hands the materials out under the guard, and completes the reset<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > drops nothing when the new conversation is refused<br>`packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` waits out a revocation and writes as the connection that is active then | 「同じトランザクションで」はリセットの前後の状態だけで確かめる |

## listAiClientConnections.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 4 | `packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` records the authorization, guards each call, and revokes irreversibly<br>`packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` leaves a write awaiting approval and does not run it<br>`packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` fails a call whose operation has left the catalogue |  |
| 11 | `packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` enableBot adds the bot's connection beside the external ones, once however often it is pressed<br>`packages/core/src/adapters/cloudflare/__tests__/legacyConnections.integration.test.ts` lists every one of them while they are still in the old table | oauth の要素の `clientName` は `legacyConnections.integration.test.ts` が別の名前で固定 |
| 12 | `packages/core/src/application/bot/__tests__/executeBotToolCall.integration.test.ts` runs a read without an approval and records its output<br>`packages/core/src/application/bot/__tests__/recordToolCallFailure.integration.test.ts` fails a requested call |  |

## revokeAiClientConnection.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 10 | `packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` a revoked bot connection stays revoked, and enableBot makes a new one<br>`packages/core/src/application/bot/__tests__/messages.integration.test.ts` appendUserMessage > needs the bot connection<br>`packages/core/src/application/bot/__tests__/approveBotToolCall.integration.test.ts` waits out a revocation and writes as the connection that is active then<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` getConversation > reads while the bot is disabled<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` renameConversation > renames while the bot is disabled<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` deleteConversation > deletes while the bot is disabled<br>`packages/core/src/application/bot/__tests__/botSettings.integration.test.ts` getBotSettings > says whether the bot is enabled now |  |

## revokeAllAiClientConnections.md

| 行 | テスト | 備考 |
| --- | --- | --- |
| 9 | `packages/core/src/application/identity/__tests__/aiClientConnections.integration.test.ts` revokeAll revokes every active connection, skips the revoked ones, and converges on a re-run<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` startConversation > drops nothing when the new conversation is refused |  |
