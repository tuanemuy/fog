# テストケースと自動テストの対応

`spec/testcases/` の bot の各行（と identity の bot 接続の行）を固定している自動テストの対応表で、行の文言は spec のものが正である。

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
| 3 | `packages/core/src/application/bot/__tests__/conversations.integration.test.ts` applyGeneratedTitle > refuses a title of several lines<br>`packages/core/src/application/bot/__tests__/conversations.integration.test.ts` listConversations > shows the head of the first and of the latest message |  |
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
