import { ChartArea, History, ThLarge } from "@vicons/fa";

const consoleTools = [
  { id: "activity", field: "activityUrl", name: "活动历史", icon: History },
  { id: "monitoring", field: "monitoringUrl", name: "NAS 资源监控", icon: ChartArea },
  { id: "dashboard", field: "dashboardUrl", name: "NAS 控制台", icon: ThLarge },
];

export function availableConsoleTools(user) {
  return user?.role === "admin" ? consoleTools.filter(({ field }) => user[field]) : [];
}
