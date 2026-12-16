---
title: Agent 上线后的 Trace 埋点与质量
---

# Agent 上线后的 Trace 埋点与质量

> 面试题：Agent 上线之后，怎么验证用户的任务是否完成？怎么判断执行过程的质量？

我会先用 ID 串联一次任务的执行记录，在五个关键位置埋点，再根据这些记录分别评估结果质量、过程质量、执行效率和用户体验。

举个例子，用户要求把会议 123 改到下午四点。Agent 先改了会议 456，随后又改对了会议 123。两次接口调用都能返回成功，但用户没有授权修改会议 456。**检查最终状态可以确认目标会议是否改对，检查调用轨迹和变更记录可以发现误操作。**

## 1. 通过哪些 ID 组织执行记录？

| ID | 粒度 | 作用 |
| --- | --- | --- |
| Session ID | 会话 | 关联用户的多轮对话 |
| Task ID | 业务任务 | 关联完成同一个业务任务所需的多轮交互 |
| Trace ID | 请求 | 串联一次完整的 Agent 执行链路 |
| Span ID | 操作 | 标识每一次 LLM 调用、工具调用等操作 |
| Parent Span ID | 调用关系 | 记录当前操作所属的父操作 |
| Tool Call ID | 工具调用 | 关联模型发出的工具调用请求和对应的返回结果 |

例如，用户第一次请求修改会议时，系统查询到多场同名会议。用户第二次补充信息后，Agent 才能完成修改。这两次请求各有一条 Trace，统计任务成功率时按同一个 Task ID 计算。

~~~text
Session ID（一次用户会话）
└── Task ID（一个业务任务）
    ├── Trace ID 001（用户第一次请求）
    │   └── Agent Run
    │       ├── Span 01：LLM Call
    │       ├── Span 02：Tool Call
    │       └── Span 03：向用户请求澄清
    └── Trace ID 002（用户补充信息）
        └── Agent Run
            ├── Span 04：LLM Call
            ├── Span 05：Tool Call
            │   └── Span 06：Database Update
            └── Span 07：Final Response
~~~

## 2. 需要在哪些位置埋点？

| 埋点位置 | 埋点时机 | 目的 |
| --- | --- | --- |
| 用户请求层（User Query） | 用户请求进入系统时 | 记录用户意图和任务上下文 |
| 模型推理层（LLM Inference） | 每次 LLM 调用前后 | 记录模型当时看到的信息和输出的决策 |
| 工具调用层（Tool Execution） | 每次 Tool Call 执行前后 | 记录 Agent 发出的动作和工具返回结果 |
| 环境交互层（Environment） | 环境状态发生变化时 | 记录实际执行效果，定位副作用 |
| 任务结束与反馈层（Outcome & Feedback） | 任务结束及用户反馈产生时 | 记录最终结果和用户体验 |

~~~text
用户请求 → 模型推理 → 工具调用 → 环境交互
              ↑                   │
              └── 工具返回结果 ────┘

模型决定结束 → 最终回复 → 用户反馈
~~~

## 3. 每个位置具体埋哪些数据？

### 3.1 用户请求层（User Query）

| 埋点字段 | 含义 |
| --- | --- |
| `user_query` | 用户原始请求 |
| `conversation_history` | 必要的历史对话上下文 |
| `task_type` | 任务类型 |
| `model_version` | 模型版本 |
| `prompt_version` | Prompt 版本 |
| `start_time` | 任务开始时间 |

这些字段帮助我们还原用户目标，也方便按任务类型、模型版本和 Prompt 版本对比效果。

### 3.2 模型推理层（LLM Inference）

| 埋点字段 | 含义 |
| --- | --- |
| `step_id` | 当前执行步数 |
| `input_messages` | 模型输入上下文或其引用 |
| `model_output` | 模型可见输出 |
| `input_tokens` | 输入 Token 数量 |
| `output_tokens` | 输出 Token 数量 |
| `latency` | 模型推理耗时 |
| `finish_reason` | 模型停止原因 |
| `status` | 模型调用是否成功 |

逐次记录模型调用，可以分析模型在当时的信息下做了什么决策，以及每轮消耗的时间和成本。

### 3.3 工具调用层（Tool Call）

| 埋点字段 | 含义 |
| --- | --- |
| `tool_name` | 工具名称 |
| `arguments` | 工具调用参数 |
| `observation` | 工具返回结果 |
| `status` | 工具执行状态 |
| `error_type` | 错误类型 |
| `retry_count` | 重试次数 |
| `latency` | 工具调用耗时 |
| `step_id` | 当前执行步骤 |

这是评估过程质量的核心数据。把上一步返回的对象 ID 和下一步传入的参数对照起来，就能发现一部分选错对象的问题。

### 3.4 环境交互层（Environment）

| 埋点字段 | 含义 |
| --- | --- |
| `initial_state` | 任务执行前的相关环境状态 |
| `entity_id` | 被操作对象的 ID |
| `operation` | 增删改等操作类型 |
| `before_state` | 单次操作前的状态 |
| `after_state` | 单次操作后的状态 |
| `state_diff` | 具体发生变化的字段及其前后值 |
| `final_state` | 任务执行后的相关环境状态 |

通过数据库审计日志、业务变更记录获取相关对象的状态变化，无需保存整个数据库的快照。将变更记录关联到 Trace ID 和 Tool Call ID，有助于区分 Agent 操作和其他用户的并发修改。

### 3.5 任务结束与用户反馈层（Outcome & Feedback）

| 埋点字段 | 含义 |
| --- | --- |
| `final_response` | Agent 最终回复 |
| `termination_reason` | 任务终止原因 |
| `total_steps` | 总执行步数 |
| `total_tool_calls` | 总工具调用次数 |
| `total_tokens` | 总 Token 消耗 |
| `total_latency` | 端到端耗时 |
| `total_cost` | 总执行成本 |
| `user_feedback` | 用户点赞、点踩等明确反馈 |
| `user_correction` | 用户是否纠正 Agent |
| `user_undo` | 用户是否撤销操作 |
| `user_rephrase` | 用户是否重新表述需求 |

用户可能在任务结束后才撤销操作或提出纠正，需要将后续反馈关联回原任务。涉及用户隐私和业务数据的字段应按需采集、脱敏并限制访问。

## 4. 这些指标怎么评测？

埋点记录实际发生的行为，评估器根据证据判断对错，再把判断结果汇总成指标。评估时从结果质量、过程质量、执行效率和用户体验四个维度来看。

| 评估方式 | 适用场景 |
| --- | --- |
| Trace 直接统计 | 调用次数、延迟、Token 消耗、报错率 |
| Rule-based Verifier（规则验证） | 数据库状态、参数格式、业务约束 |
| LLM-as-a-Judge（模型评估） | 用户意图、工具选择、执行合理性 |
| Human Evaluation（人工评估） | 人工抽检、复杂案例判断、校准 Judge |

### 4.1 结果质量评估（Outcome Evaluation）

**任务最终有没有完成？** 我会结合用户请求、初始状态、工具调用轨迹、最终状态、状态变化和最终回复来验证。

| 评估指标 | 计算方式 | 评估方法 |
| --- | --- | --- |
| 任务成功率（Task Success Rate） | 成功任务数 / 能判定成败的任务数 | State Verifier + Judge |
| 子目标完成率（Goal Completion Rate） | 完成的子目标数 / 已评估子目标总数 | Rule + Judge |
| 约束违反率（Constraint Violation Rate） | 违反约束的任务数 / 已评估的有约束任务数 | Rule + Judge |
| 非预期副作用率（Side Effect Rate） | 产生非预期副作用的任务数 / 已评估任务数 | State Diff + Rule |
| 虚假成功率（False Success Rate） | 实际失败但报告成功的任务数 / 报告成功且已验证的任务数 | State Verifier + Judge |

~~~text
用户请求 + 初始状态 → 提取目标和约束
工具调用 + 状态变化 + 最终状态 → 确认实际发生了什么
最终回复 → 核对 Agent 的说法与事实是否一致
                       ↓
                   Verifier
                       ↓
             Success / Failure / Unknown
~~~

从用户请求和执行前的环境状态中提取目标及约束，重点检查三件事。

1. **目标达成（Goal Satisfaction）**。用户要求修改的会议是否已改到下午四点？
2. **约束满足（Constraint Satisfaction）**。如果用户要求其他信息保持不变，会议时长、地点和参会人是否都保留了？
3. **副作用（Side Effects）**。有没有误改其他会议，或发出用户未授权的通知？

结构化任务优先通过规则和代码验证。开放性任务可以让 LLM Judge 依据原始材料和评分标准评估。证据不足时标为 `Unknown`，并单独报告**评估覆盖率**，即能判定成败的任务数占待评估任务总数的比例。

### 4.2 过程质量评估（Trajectory Evaluation）

**Agent 执行任务的每一步是否合理？** 评估每一步时，只使用当时已经可见的信息判断决策是否合理，再结合实际执行记录检查后果。

| 评估指标 | 计算方式 | 评估方法 |
| --- | --- | --- |
| 工具选择准确率（Tool Selection Accuracy） | 正确选择次数 / 已评估选择次数 | Rule + Judge |
| 参数准确率（Argument Accuracy） | 参数正确次数 / 已评估调用次数 | Schema + Rule + Judge |
| 工具执行成功率（Tool Execution Success Rate） | 工具执行成功次数 / 总调用次数 | Trace 统计 |
| 冗余调用率（Redundant Call Rate） | 冗余调用次数 / 已评估调用次数 | Rule + Judge |
| 步骤顺序正确率（Step Ordering Accuracy） | 满足依赖关系的任务数 / 已评估的有依赖任务数 | Rule + Judge |
| 错误恢复率（Error Recovery Rate） | 出现可恢复错误后成功的任务数 / 出现可恢复错误的任务数 | Trace + Verifier |
| 无效循环率（Loop Rate） | 出现无效循环的任务数 / 已评估任务数 | Rule + Judge |
| 重试率（Retry Rate） | 出现重试的任务数 / 总任务数 | Trace 统计 |

#### 示例：工具都返回成功，为什么任务仍然失败？

假设用户只要求把会议 123 改到下午四点。执行轨迹如下。

~~~text
Step 1: search_meeting
        → 返回 meeting_id = 123

Step 2: search_meeting
        → 返回 meeting_id = 123

Step 3: update_meeting(id=456, time="16:00")
        → Success

Step 4: update_meeting(id=123, time="16:00")
        → Success
~~~

| 步骤 | 行为 | 评估结果 |
| --- | --- | --- |
| Step 1 | 查询目标会议 | 正确 |
| Step 2 | 重复查询相同信息 | 可能存在冗余，需要检查是否有重查的理由 |
| Step 3 | 修改错误的会议 | 参数错误，产生非预期副作用 |
| Step 4 | 修改正确的会议 | 当前操作正确，之前的误修改仍然存在 |

目标会议最终修改成功，但是会议 456 也被误改了。这个任务整体应判为失败。只看接口返回值或只检查会议 123，都会漏掉这个问题。

#### 怎么让 LLM Judge 评估轨迹？

提供用户原始请求、历史上下文、可用工具及其描述、每一步的 Action 和 Observation、业务约束及评分标准（Rubric）。让 Judge 逐步判断工具选择、参数、执行顺序和调用必要性，并输出结构化结果。

假设确认第二次查询没有重试或复核的必要，可以得到以下结果。这里将冗余调用单独记录，`first_error_step` 指首次导致业务操作出错的步骤。

~~~json
{
  "tool_selection_correct": true,
  "argument_correct": false,
  "redundant_steps": [2],
  "error_steps": [3],
  "first_error_step": 3,
  "has_side_effect": true,
  "error_type": "wrong_entity_id"
}
~~~

**同一个任务可能有多条合理路径。** 如果用户已经提供了可靠的会议 ID，Agent 就可能省去搜索步骤。评估时重点看操作是否合理、必要，是否满足前置条件和业务约束，无需与某一条标准轨迹完全一致。

### 4.3 执行效率评估（Efficiency Evaluation）

大部分效率指标可以从 Trace 直接统计。

| 评估指标 | 计算方式 |
| --- | --- |
| 平均执行步数（Average Steps） | 总执行步数 / 总任务数 |
| 平均工具调用次数（Average Tool Calls） | 总工具调用次数 / 总任务数 |
| 平均模型调用次数（Average LLM Calls） | 总模型调用次数 / 总任务数 |
| 平均 Token 消耗（Average Token Usage） | 总 Token 消耗 / 总任务数 |
| P95 延迟（P95 Latency） | 端到端耗时的第 95 百分位数 |
| 单任务成本（Cost per Task） | 总成本 / 总任务数 |
| 每个成功任务的成本（Cost per Successful Task） | 总成本 / 成功任务数 |

比较不同 Agent 版本时，需要控制任务类型和难度，结合任务成功率一起分析。计算每个成功任务的成本时，分子也包括失败任务消耗的成本。

### 4.4 用户体验评估（User Experience Evaluation）

| 评估指标 | 计算方式 |
| --- | --- |
| 用户好评率 | 点赞数 / 有明确评价的任务数 |
| 用户差评率 | 点踩数 / 有明确评价的任务数 |
| 用户纠正率 | 用户主动纠正的任务数 / 总任务数 |
| 操作撤销率 | 用户撤销操作的任务数 / 可撤销的操作任务数 |
| 重新提问率 | 用户重新表述需求的任务数 / 总任务数 |
| 任务放弃率 | 用户中途放弃的任务数 / 总任务数 |

- **显式反馈**包括点赞、点踩和用户评分。
- **隐式反馈**包括用户纠正、重新提问、手动撤销和任务放弃。

用户反馈可以和自动评估结果交叉验证。例如，系统判定修改会议成功，用户随后却说“我说的是明天的会议”，就值得回看原始请求、工具参数和状态变化，检查评估器是否漏掉了日期约束。
