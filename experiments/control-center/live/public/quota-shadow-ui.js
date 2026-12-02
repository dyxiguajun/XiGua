const states = { available: "额度可用", allow: "建议派发", wait: "等待", reserve: "保留额度", reject: "拒绝派发" };
const activity = { active: "活动中", idle: "空闲", unknown: "未知" };
const connections = { online: "采集已连接", stale: "采样已过期", unknown: "等待采样" };
export const reasons = {
  quota_available: "额度样本有效", quota_stale: "额度样本已过期", reset_unconfirmed: "等供应商确认重置",
  provider_limit: "已达到供应商限额", quota_incomplete: "额度或重置时间缺失", quota_floor: "剩余额度已达保留线",
  duplicate_task: "任务或指令重复", task_not_authorized: "任务缺少运行授权", task_already_claimed: "已有会话认领",
  task_not_pending: "任务不在待执行状态", task_snapshot_stale: "任务快照已过期", pool_identity_unknown: "额度池未确认",
  dependencies_pending: "等待依赖任务验收", task_not_due: "尚未到最早执行时间",
  pool_device_unverified: "目标设备尚未提供此额度池的全部窗口", worker_capability_unverified: "目标 Worker 的能力或池绑定尚未验证",
  budget_invalid: "预算配置无效", budget_limit: "超出预算或未设置预算", usage_estimate_missing: "缺少额度用量估计",
  quota_headroom: "预估消耗会触及保留额度", device_unavailable: "目标设备采集不可用", agent_busy: "Agent 活动中",
  user_active: "用户活动中", activity_unknown: "用户或 Agent 活动尚无法确认",
  outside_dispatch_window: "未到派发时间窗", outside_burn_window: "未到临期 Backlog 时间窗",
  manual_active_authorized: "当前有人使用设备，已手动授权在隔离 Worktree 运行",
  quota_and_activity_ready: "额度、活动与时间窗允许", task_instructions_missing: "缺少任务指令",
  shadow_capacity_reserved: "同一设备或额度池已有影子建议",
};

export function quotaShadowUI({ get, el, request, dateTime, percent, tag }) {
  let pending;
  function render(data) {
    get("quota-shadow-status").textContent = data.taskSource === "unconfigured"
      ? "未配置可派发任务源。以下按真实额度计算。" : data.recommendations.length ? "已计算待执行任务的影子建议。" : "暂无待执行任务。";
    get("quota-shadow-devices").replaceChildren(...data.devices.map((device) => el("p",
      device.label + " · " + connections[device.deviceState] + " · 用户 " + activity[device.userActivity] +
      " · Agent " + activity[device.agentActivity], "meta")));
    get("quota-shadow-pools").replaceChildren(...data.pools.map((pool, index) => {
      const card = el("article", null, "quota-card");
      const heading = el("div", null, "section-title");
      heading.append(el("h3", "额度池 " + (index + 1)), tag(states[pool.decision], pool.decision === "available"));
      card.append(heading);
      for (const window of pool.windows) {
        const duration = window.minutes === 300 ? "5 小时" : window.minutes === 10080 ? "周" :
          window.minutes === 43200 ? "30 天" : window.minutes ? window.minutes + " 分钟" : "期限未知";
        const used = window.usedPercent == null ? "使用量未知" : "已用 " + percent(window.usedPercent);
        card.append(el("p", duration + " · " + used + " · " + reasons[window.reason], "details"),
          el("p", "重置 " + dateTime(window.resetsAt) + " · 采样 " + dateTime(window.observedAt), "meta"));
      }
      return card;
    }));
    get("quota-shadow-tasks").replaceChildren(...data.recommendations.map((task) => el("p",
      task.id + " · " + states[task.decision] + " · " + task.reasons.map((code) => reasons[code] ?? code).join("、"), "details")));
  }
  return {
    load() {
      pending ??= request("/api/quota-shadow").then(render).catch(() => {
        get("quota-shadow-status").textContent = "额度影子策略暂不可用。";
        for (const id of ["quota-shadow-devices", "quota-shadow-pools", "quota-shadow-tasks"]) get(id).replaceChildren();
      }).finally(() => { pending = undefined; });
      return pending;
    },
  };
}
