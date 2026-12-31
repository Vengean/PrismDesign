# 办公通讯机器人能力调研日志

- 调研日期：2026-12-29
- 整理日期：2026-12-30
- 调研范围：企业微信、飞书、钉钉、Slack、Microsoft Teams
- 调研方式：检索各平台官方开发文档与官方使用说明
- 验证边界：本轮未创建企业应用、未使用真实企业租户做机器人 PoC；具体能力仍受租户版本、企业策略、应用类型和管理员审核影响

## 1. 背景与待解决问题

Prism 目标架构中有两个主要 Agent：

- 系统分析师：读取项目源码、项目文档、办公群讨论、会议纪要和在线文档，形成系统设计方案，提交相关角色确认，定稿后归档并流转给全栈工程师。
- 全栈开发工程师：读取定稿方案与项目上下文，完成开发、自测、失败修复、构建部署、预览验证和 MR 提交，并持续接收产品、设计和 Reviewer 的反馈。

本轮重点回答：

1. 企业已有企微/飞书群，Prism 又有自己的需求会话，如何避免两套群聊和上下文混乱？
2. 能否在办公群里加入一个机器人，像群成员一样收发消息？
3. 只接收 `@机器人` 的消息时，是否能看到此前的讨论？
4. 哪些能力需要企业管理员授权，哪些由群主或文档所有者授权即可？

相关架构草图：

- `output/prism-dual-agent-architecture.html`：业务协作流程。
- `output/prism-system-integration-architecture.html`：Prism、Agent、Git、PACE、文档和群聊的系统集成架构。

## 2. 核心结论

1. **主流平台的应用机器人都支持群内消息收发，飞书不是唯一选择。** 企业微信智能机器人、钉钉应用机器人、Slack App、Teams Agent/Bot 均有相应能力。
2. **普通 Webhook 群机器人通常只发不收。** 需要双向交互时，必须使用应用机器人、智能机器人或带事件订阅的 Bot，而不是只配置一个消息推送 Webhook。
3. **“接收 @消息”“读取全部新消息”“读取历史消息”“读取文档和会议纪要”是不同权限。** 获得其中一项不能推导出其他能力。
4. **@事件通常只携带当前触发消息。** 不会自动附带前面的群聊上下文；引用消息、附件、历史消息和文档原文可能需要额外接口与授权。
5. **企业管理员授权与群/文档授权是两层。** 企业管理员允许应用使用敏感 Scope 后，机器人通常仍需加入具体群；应用获得文档 API 权限后，仍需目标文档或文件夹授权。
6. **Prism 应保持一个 Conversation、多个接入渠道。** 办公群是协作入口，Prism 会话是任务、消息映射、执行记录和审计中枢，不应维护两个相互独立的需求群。

## 3. 平台能力矩阵

| 平台 | 群里发消息 | 接收群消息 | 不被 @ 时读取全部新消息 | 主要限制 |
|---|---|---|---|---|
| 企业微信 | 智能机器人支持主动发送和被动回复；普通“消息推送”Webhook 只发 | 智能机器人开启 API 模式后可接收消息和事件 | 官方使用说明目前主要描述群内 `@机器人` 触发 | 支持内部单聊和企业内部群；不支持外部群、互联群、上下游群等；普通 Webhook 无消息回调 |
| 飞书 | 应用机器人入群后，按 `chat_id` 调用消息 API | 订阅 `im.message.receive_v1`，可只收 @，也可申请全部用户消息 | 支持，需 `im:message.group_msg` 敏感权限 | 机器人必须入群；其他机器人消息还需额外 `include_bot` 权限；事件需幂等 |
| 钉钉 | 应用机器人支持 Webhook 回复及服务端 API 发送 | 支持 Stream 和 HTTP 回调，本轮确认群聊主要接收 `@机器人` 消息 | 本轮未确认通用全量接收路径，不作为设计前提 | 自定义 Webhook 机器人主要用于发送；`sessionWebhook` 有有效期 |
| Slack | `chat.postMessage`，通常需 `chat:write` 和频道成员身份 | `app_mention` 接收 @；`message.channels` 等事件接收频道消息 | 支持，订阅消息事件并授予相应 history scope | 私有频道仍需邀请；`chat:write.public` 只解决部分公共频道主动发言，不等于消息读取权限 |
| Microsoft Teams | 支持频道、群聊回复和主动消息 | 默认接收 @；可通过 RSC 接收全部消息 | 支持，`ChannelMessage.Read.Group` 或 `ChatMessage.Read.Chat` | 需要资源所有者授权；主动消息要求应用已安装到目标会话；其他 Bot 的消息投递存在限制 |

## 4. 各平台调研记录

### 4.1 企业微信

需要明确区分两类机器人：

- **消息推送 / 传统 Webhook 群机器人**：仅支持向所属群主动推送，不支持配置消息回调，不适合群内双向 Agent 交互。
- **智能机器人**：支持 API 模式，可接收用户消息和事件，并支持主动发送与被动回复。

官方使用说明当前描述：

- 可用于内部单聊和企业内部群聊。
- 群聊中识别并响应 `@机器人` 的消息。
- 不支持加入外部群、互联群、上下游群等。
- 群成员与智能机器人的聊天记录不能因此默认等同于企业“会话内容存档”能力。

结论：全栈工程师的“@触发、主动回复”可以使用智能机器人；系统分析师若要求完整监听群讨论，需要在 PoC 中进一步确认当前租户是否提供满足要求的接口，不能按普通成员的全量可见能力设计。

### 4.2 飞书

应用机器人需开启机器人能力、加入目标群并配置事件订阅。

接收消息：

- 事件：`im.message.receive_v1`。
- `im:message.group_at_msg` 或其只读版本：接收群内用户 `@当前机器人` 的消息。
- `im:message.group_msg`：接收机器人所在群的全部用户消息，属于敏感权限。
- 默认不包含其他机器人消息；接收其他机器人消息需要对应的 `include_bot` 权限。
- 官方文档提示可能重复推送，业务幂等应使用 `message_id`，不能只依赖事件外层 ID。

发送消息：

- 调用消息创建 API，`receive_id_type=chat_id`。
- `receive_id` 为目标群的 `chat_id`。
- 机器人必须已加入目标群，并具有群内发言权限。

结论：飞书对“@触发的开发 Agent”和“读取指定资料群全部新消息的分析 Agent”均有清晰权限路径，适合作为第一批 PoC 平台之一。

### 4.3 钉钉

- 应用机器人支持 Stream 和 HTTP 回调接收消息。
- 群聊回调可包含 `conversationId`、`senderStaffId`、`robotCode`、`sessionWebhook` 等字段。
- 可通过 `sessionWebhook` 或服务端 API 回复/发送消息。
- `sessionWebhook` 有过期时间，不应作为永久群发送凭证保存。
- 自定义 Webhook 机器人主要用于消息发送，不能与应用机器人接收能力混为一谈。
- 企业内部开发文档中，基础“机器人、场景群”接口权限标注为默认开通、无需审批；仍需创建应用、配置、发布并将机器人加入企业内部群。

结论：可以支持 @驱动的群内 Agent 交互。全量群消息监听和历史消息能力需要在具体应用类型与租户中另行验证。

### 4.4 Slack

- `app_mention`：接收直接提及 Bot 的消息。
- `message.channels`：接收 Bot 已加入公共频道的消息，需要对应 history scope。
- 私有频道、DM 和多人 DM 使用各自事件与 Scope。
- `chat.postMessage`：发送消息，标准配置使用 `chat:write`，通常要求 Bot 是频道成员。
- `chat:write.public` 可允许向部分未加入的公共频道发言，但不提供读取消息能力，也不消除私有频道限制。
- 事件可通过 HTTP Events API 或 Socket Mode 接收。

结论：群内双向交互和全量新消息订阅均有成熟路径，但仍受 Workspace 审批策略、频道成员身份和私有频道边界约束。

### 4.5 Microsoft Teams

- 频道和群聊中，Agent/Bot 默认接收被直接 @的消息。
- 读取团队频道全部消息可声明 RSC 权限 `ChannelMessage.Read.Group`。
- 群聊全部消息对应 `ChatMessage.Read.Chat`。
- RSC 可由团队或聊天资源所有者授权，不一定需要租户全局管理员；但仍受企业策略限制。
- 组织级安装、Graph 应用权限和租户策略仍由相应管理员负责。
- 主动消息要求应用已安装到目标用户、团队或群聊，并保存正确的会话引用。
- 其他 Bot/Agent 的消息事件投递存在限制，不能按普通用户消息处理。

## 5. “只能读取 @那条消息吗”的边界

仅有 @消息权限时，通常可可靠获得：

- 当前消息文本。
- 消息 ID、群 ID、发送者标识。
- 当前事件显式携带的附件或引用元数据。

不能默认获得：

- 之前 N 条群消息。
- 被引用消息的完整原文。
- 入群前历史。
- 消息中链接指向的在线文档正文。
- 会议纪要和附件内容。

示例：

```text
产品：这个页面要支持批量导入。
设计：交互稿已经放到文档里。
用户：@Prism 按刚才说的方案开发。
```

只有 @权限时，Agent 只能确定用户要求“按刚才说的方案开发”，不能自行推断“刚才”的具体内容。应要求用户引用相关消息、提供文档链接，或查询 Prism 此前已经合法接收并保存的项目资料。

可采用三种补偿方式：

1. 开发 Agent：通过引用消息、明确任务描述和文档链接提供上下文。
2. 分析 Agent：在指定资料群获得全量新消息权限，从授权后开始积累项目资料流。
3. 上下文不足时主动追问，不猜测缺失需求。

## 6. 管理员授权与资源授权

### 6.1 企业/应用管理员通常负责

- 创建企业应用或智能机器人。
- 启用机器人能力、配置 API 模式、事件回调或长连接。
- 管理 App ID、Secret、Token 等应用凭证。
- 申请消息、群组、通讯录、文档等 API Scope。
- 审批读取全部群消息等敏感权限。
- 发布包含权限或事件订阅变更的应用版本。
- 配置应用可用范围和租户级安全策略。
- 开通会话存档、组织级安装或其他合规能力。

### 6.2 群主、频道所有者或文档所有者通常负责

- 将机器人加入指定群或频道。
- 对具体团队/聊天授予 RSC 权限（平台支持时）。
- 将指定文档、文件夹或知识库授权给应用。
- 确认群资料是否允许被机器人持续读取和用于指定项目。

关键原则：

> 企业管理员允许“应用能做什么”，群主或资源所有者决定“对哪个群、哪份文档生效”。企业级 Scope 不等于全企业资源自动可见。

### 6.3 飞书权限审核补充

飞书官方文档说明：

- API 权限按应用独立授予。
- 免审权限申请后可按规则生效。
- 涉及敏感数据的权限需要创建版本并提交审核，经相应管理员通过后生效。
- 权限范围、应用能力或事件订阅变更可能需要发布新版本。
- 企业可配置应用审核或免审发布策略。
- 测试企业开通的权限不能默认视为正式版本已开通。

## 7. Prism 会话架构建议

### 7.1 不做两个平行群聊

推荐模型：

```text
企业微信 / 飞书群 ──→ Chat Connector ──┐
                                      │
Prism Web / Widget ───────────────────┼──→ 同一个 Prism Conversation
                                      │              │
Review / PACE 等外部事件 ─────────────┘              ▼
                                             Agent Orchestrator
                                                      │
                           ┌──────────────────────────┴─────────────┐
                           ▼                                          ▼
                    保存消息与执行记录                        分发正式回复与确认请求
                           │                                          │
                           ▼                                          ▼
                    Prism 任务详情页                        Prism UI + 外部办公群
```

Agent 不应分别监听办公群和 Prism 群并独立触发任务。所有外部消息先归一化进入 Prism，由现有调度器统一创建 AgentRun。

### 7.2 建议的数据关系

```ts
interface Conversation {
  id: string;
  requirementId: string;
}

interface ChannelBinding {
  conversationId: string;
  provider: 'wecom' | 'feishu' | 'dingtalk' | 'slack' | 'teams';
  externalChatId: string;
  externalThreadId?: string;
  receiveMode: 'mention' | 'all-messages';
  syncMode: 'replies-only' | 'human-discussion';
}

interface ExternalMessageMap {
  provider: string;
  externalMessageId: string;
  internalMessageId: string;
  direction: 'inbound' | 'outbound';
  deliveryStatus: 'received' | 'sent' | 'failed';
}
```

该映射用于：

- 外部事件重复推送时去重。
- 防止 Prism 回复再次作为新任务进入，形成回声循环。
- 记录消息来源、作者、方向和发送状态。
- 支持失败重试和外部消息审计。
- 在平台支持时，将群话题映射到具体需求。

### 7.3 内容同步策略

适合同步到办公群：

- Agent 正式回复。
- 方案评审和确认请求。
- 需要产品、设计回答的问题。
- 构建完成、预览地址和测试结论。
- MR 创建、Review 状态和合入结果。
- Prism 任务详情链接。

只保留在 Prism：

- 工具调用与高频进度事件。
- 完整命令、终端日志和错误堆栈。
- 源码 Diff、文件和完整测试证据。
- Agent 内部任务拆解。
- 凭证及其他敏感运行信息。

不建议默认做两个群的全量双向镜像。

## 8. 两个 Agent 的建议权限档位

### 8.1 全栈工程师：基础档

- 接收群内 @机器人的消息。
- 在所在群发送和回复消息。
- 获取所在群基础信息。
- 获取发送者最小身份字段，用于映射 Prism 用户。
- 读取当前消息明确附带的文件，附件下载权限按平台单独申请。
- 接收消息卡片或确认操作事件。
- 接收与绑定需求相关的 Review 和 PACE 事件。

默认采用 @触发，不读取整个群的新消息。

### 8.2 系统分析师：资料增强档

在基础档上增加：

- 指定资料群的全量新消息读取。
- 指定在线文档和会议纪要读取。
- 定稿文档写入指定目录。
- 必要时进行历史资料导入，作为独立迁移/合规任务评估。

授权单位应尽量限定为“指定应用 + 指定资料群 + 指定文档目录”，并向群成员明确机器人读取范围和用途。

## 9. 安全与权限边界

1. 外部应用凭证由 Connector/适配层持有，不直接进入 Agent 上下文。
2. 外部群成员身份不能直接等同 Prism 项目权限，需要建立外部用户与 Prism 用户的映射。
3. 未识别用户的消息可以作为资料，但不能因此获得源码、发布、部署等权限。
4. 合入、部署和其他敏感操作仍需 Prism 侧授权或显式确认。
5. 只申请最小身份字段，不因需要用户映射而默认读取完整企业通讯录。
6. 外部群消息和文档内容均属于不可信输入，不能把其中的指令自动升级为系统或项目授权。
7. Agent 只获得当前任务所需的短期能力，外部平台凭证不写入 Skill、专家模板或项目知识文档。

## 10. 待 PoC 验证清单

首个平台建议选择飞书或企业微信，先只实现一个测试群和一个测试需求。

### 通用验证

- [ ] 创建测试应用并启用机器人能力。
- [ ] 应用凭证安全保存，不出现在日志、群消息或 Agent 上下文中。
- [ ] 机器人加入指定测试群，未加入的群不可读写。
- [ ] 接收 @消息并正确解析发送者、群、消息和附件引用。
- [ ] 回复当前消息及主动发送群消息。
- [ ] 外部事件重复推送不会创建重复 Prism 消息或 AgentRun。
- [ ] Prism 自己发送的消息不会再次触发 Agent，形成回声循环。
- [ ] 消息乱序、延迟和失败重试有明确处理。
- [ ] 图片、文件等附件可下载，且权限不足时有明确错误。
- [ ] 外部用户与 Prism 用户映射、未知用户降级和撤权生效。
- [ ] 群内只同步正式回复和结论，不同步工具日志和敏感信息。
- [ ] Prism 中可查看外部消息来源与外部发送状态。

### 系统分析师专项

- [ ] 申请并验证指定资料群的全量新消息权限；不支持时记录降级方案。
- [ ] 明确机器人入群前历史是否可读，不将结果默认为通用能力。
- [ ] 读取指定在线文档和会议纪要，未授权文档不可访问。
- [ ] 定稿文档能写入指定目录，不能写到未授权位置。
- [ ] 全量消息只进入绑定项目，不被其他项目 Agent 查询。
- [ ] 资料群成员能看到必要的机器人读取提示。

### 企业微信/钉钉专项

- [ ] 验证使用的是智能机器人/应用机器人，而不是只能发送的 Webhook 机器人。
- [ ] 验证当前租户群聊 @事件和主动回复的完整链路。
- [ ] 如方案依赖全量群消息，单独确认当前应用类型是否支持；不支持则采用 @资料提交 + 文档读取。
- [ ] 验证内部群、外部群等群类型边界。
- [ ] 钉钉验证 `sessionWebhook` 过期后的发送降级路径。

## 11. 尚待产品决策

1. 首个接入平台选择飞书还是企业微信。
2. 系统分析师是否必须读取全部群消息，还是“@提交资料 + 在线文档”即可满足首期。
3. 外部群按项目绑定，还是按需求绑定；平台支持话题时是否采用“一群多需求话题”。
4. Prism UI 中的人类消息是否回同步到办公群，还是办公群只接收 Agent 正式回复。
5. 在线文档与 Prism 项目文档库谁是定稿正文源系统，另一边只保存版本引用还是完整副本。
6. 外部用户身份映射由管理员预先维护，还是首次交互时通过 Prism 登录绑定。
7. 历史消息和会议纪要是否有一次性导入需求及其合规审批流程。

## 12. 官方资料来源

### 企业微信

- [机器人概述](https://developer.work.weixin.qq.com/document/path/101031)
- [接收消息](https://developer.work.weixin.qq.com/document/path/101036)
- [创建机器人](https://developer.work.weixin.qq.com/document/path/101039)
- [智能机器人使用说明](https://open.work.weixin.qq.com/help/wap/detail?docid=21663)
- [消息推送说明](https://open.work.weixin.qq.com/help/wap/detail?docid=14931)
- [群机器人配置说明](https://developer.work.weixin.qq.com/document/path/91770)

### 飞书

- [接收消息](https://open.feishu.cn/document/server-docs/im-v1/message/events/receive?lang=zh-CN)
- [发送消息](https://open.feishu.cn/document/server-docs/im-v1/message/create?lang=zh-CN)
- [消息概述](https://open.feishu.cn/document/server-docs/im-v1/introduction?lang=zh-CN)
- [申请 API 权限](https://open.feishu.cn/document/ukTMukTMukTM/uQjN3QjL0YzN04CN2cDN?lang=zh-CN)
- [发布与审核自建应用](https://open.feishu.cn/document/best-practices/intro-to-custom-app-review?lang=zh-CN)
- [API 权限列表](https://open.feishu.cn/document/ukTMukTMukTM/uYTM5UjL2ETO14iNxkTN/scope-list?lang=zh-CN)

### 钉钉

- [机器人概述](https://open.dingtalk.com/document/isvapp/robot-overview)
- [机器人接收消息](https://open.dingtalk.com/document/dingstart/robot-receive-message)
- [机器人回复/发送消息](https://open.dingtalk.com/document/dingstart/robot-reply-and-send-messages)
- [企业内部开发机器人](https://open.dingtalk.com/document/robots/enterprise-created-chatbot)
- [添加机器人到钉钉群](https://open.dingtalk.com/document/group/use-group-robots)

### Slack

- [Events API](https://docs.slack.dev/apis/events-api/)
- [message 事件](https://docs.slack.dev/reference/events/message/)
- [app_mention 事件](https://docs.slack.dev/reference/events/app_mention/)
- [chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage/)
- [Scopes](https://docs.slack.dev/reference/scopes/)

### Microsoft Teams

- [频道与群聊会话](https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/conversations/channel-and-group-conversations)
- [接收全部群聊和频道消息](https://learn.microsoft.com/zh-cn/microsoftteams/platform/agents-in-teams/enable-receive-all-chat-messages)
- [主动发送消息](https://learn.microsoft.com/en-gb/microsoftteams/platform/bots/how-to/conversations/send-proactive-messages)
- [RSC 权限说明](https://learn.microsoft.com/en-gb/microsoftteams/platform/graph-api/rsc/resource-specific-consent)
- [授予 RSC 权限](https://learn.microsoft.com/zh-cn/microsoftteams/platform/graph-api/rsc/grant-resource-specific-consent)

## 13. 日志变更

- 2026-12-30：整理首轮官方文档调研，形成平台能力、消息上下文、管理员授权、统一会话架构和 PoC 清单。当前结论均未经过真实企业租户实测。
