import { PageHeader } from "@/components/ui/Primitives";
import { useState, useEffect } from "react";
import { Check, HardDrive, RefreshCw } from "lucide-react";
import { clearAllDatabaseTables, getTotalHistoryCount } from "../utils/db";
import { getStorageValue, setStorageValue, setStorageValues } from "../utils/storage";
import {
  IS_SYNC_DELETE,
  SYNC_INTERVAL,
  IS_SYNC_DELETE_FROM_BILIBILI,
  HIDDEN_MENUS,
  DATE_SELECTION_MODE,
  HISTORY_LOAD_MODE,
  HISTORY_DISPLAY_MODE,
  HISTORY_VISIT_SYNC_ENABLED,
  FIRST_RUN_GUIDE_COMPLETED,
  HISTORY_EVENT_MIGRATION_REPORT,
} from "../utils/constants";
import toast from "react-hot-toast";
import { Checkbox } from "../components/Checkbox";
import { Select } from "../components/Select";
import { checkStorageHealth, formatStorageSize, StorageHealthReport } from "../utils/storageHealth";

const Settings = () => {
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [isSyncDelete, setIsSyncDelete] = useState(true);
  const [isSyncDeleteFromBilibili, setIsSyncDeleteFromBilibili] = useState(true);
  const [hiddenMenus, setHiddenMenus] = useState<string[]>([]);
  const [dateSelectionMode, setDateSelectionMode] = useState<"range" | "single">("range");
  const [historyLoadMode, setHistoryLoadMode] = useState<"pagination" | "scroll">("pagination");

  const [showResetResultDialog, setShowResetResultDialog] = useState(false);
  const [resetResult, setResetResult] = useState("");
  const [resetSucceeded, setResetSucceeded] = useState(false);
  const [isResetLoading, setIsResetLoading] = useState(false);
  const [resetStatus, setResetStatus] = useState("");

  const [syncInterval, setSyncInterval] = useState<number | string>(30);
  const [syncVisits, setSyncVisits] = useState(false);
  const [storageHealth, setStorageHealth] = useState<StorageHealthReport | null>(null);
  const [isCheckingStorage, setIsCheckingStorage] = useState(false);
  const [storageHealthError, setStorageHealthError] = useState("");
  const [historyCounts, setHistoryCounts] = useState({ content: 0, visit: 0 });
  const [historyMigrationSkipped, setHistoryMigrationSkipped] = useState(0);

  const refreshStorageHealth = async (showSuccess = false) => {
    setIsCheckingStorage(true);
    setStorageHealthError("");
    try {
      const [report, contentCount, visitCount] = await Promise.all([
        checkStorageHealth(true),
        getTotalHistoryCount("content"),
        getTotalHistoryCount("visit"),
      ]);
      setStorageHealth(report);
      setHistoryCounts({ content: contentCount, visit: visitCount });
      const migrationReport = await getStorageValue<{ skipped?: number }>(
        HISTORY_EVENT_MIGRATION_REPORT,
        {},
      );
      setHistoryMigrationSkipped(Number(migrationReport.skipped) || 0);
      if (showSuccess) toast.success("存储保护状态已刷新");
    } catch (error) {
      console.error("检查存储保护状态失败:", error);
      setStorageHealthError(error instanceof Error ? error.message : "未知错误");
      if (showSuccess) toast.error("存储保护状态检查失败");
    } finally {
      setIsCheckingStorage(false);
    }
  };

  useEffect(() => {
    // 加载设置
    const loadSettings = async () => {
      const syncDelete = await getStorageValue(IS_SYNC_DELETE, true);
      const syncDeleteFromBilibili = await getStorageValue(IS_SYNC_DELETE_FROM_BILIBILI, true);
      const menus = await getStorageValue<string[]>(HIDDEN_MENUS, []);
      const storedSyncInterval = await getStorageValue(SYNC_INTERVAL, 30);
      const storedSyncVisits = await getStorageValue(HISTORY_VISIT_SYNC_ENABLED, false);
      const storedDateMode = await getStorageValue(DATE_SELECTION_MODE, "range");
      const storedHistoryLoadMode = await getStorageValue(HISTORY_LOAD_MODE, "pagination");
      const migrationReport = await getStorageValue<{ skipped?: number }>(
        HISTORY_EVENT_MIGRATION_REPORT,
        {},
      );

      setIsSyncDelete(syncDelete);
      setIsSyncDeleteFromBilibili(syncDeleteFromBilibili);
      setHiddenMenus(
        menus.includes("WebDAV") && !menus.includes("数据备份") ? [...menus, "数据备份"] : menus,
      );
      setSyncInterval(storedSyncInterval);
      setSyncVisits(storedSyncVisits);
      setDateSelectionMode(storedDateMode as "range" | "single");
      setHistoryLoadMode(storedHistoryLoadMode as "pagination" | "scroll");
      setHistoryMigrationSkipped(Number(migrationReport.skipped) || 0);
    };
    loadSettings();
    void refreshStorageHealth();
  }, []);

  const handleSyncVisitsChange = async (enabled: boolean) => {
    try {
      await setStorageValues({
        [HISTORY_VISIT_SYNC_ENABLED]: enabled,
        ...(!enabled && { [HISTORY_DISPLAY_MODE]: "content" }),
      });
      setSyncVisits(enabled);
    } catch {
      toast.error("保存按观看同步设置失败，请重试");
    }
  };

  const handleSyncDeleteChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.checked;
    setIsSyncDelete(newValue);
    await setStorageValue(IS_SYNC_DELETE, newValue);
  };

  const handleSyncDeleteFromBilibiliChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.checked;
    setIsSyncDeleteFromBilibili(newValue);
    await setStorageValue(IS_SYNC_DELETE_FROM_BILIBILI, newValue);
  };

  const toggleHiddenMenu = async (title: string, checked: boolean) => {
    let newMenus;
    if (!checked) {
      // if unchecked, remove from hidden (show it)
      // logic: hiddenMenus contains items to HIDE.
      // Checkbox "Hide XXX". Checked = Included in hiddenMenus.
      // So if checkbox says "Hide Favorites" is checked, we add to list.
      // Wait, toggleHiddenMenu logic was:
      // if includes -> remove. else -> add.
      // Checkbox onChange gives NEW checked state.
      // If checked=true (user wants to Hide), we Add to list.
      // If checked=false (user wants to Show), we Remove from list.
      newMenus = hiddenMenus.filter((t) => t !== title);
    } else {
      newMenus = [...hiddenMenus, title];
    }
    // Correct logic re-check:
    // If we receive `checked` as true, it means "Hide this menu". So title should be in hiddenMenus.
    if (checked) {
      if (!hiddenMenus.includes(title)) newMenus = [...hiddenMenus, title];
      else newMenus = hiddenMenus;
    } else {
      newMenus = hiddenMenus.filter((t) => t !== title);
    }

    setHiddenMenus(newMenus);
    await setStorageValue(HIDDEN_MENUS, newMenus);
  };

  const replayFirstRunGuide = async () => {
    await setStorageValue(FIRST_RUN_GUIDE_COMPLETED, false);
    toast.success("首次引导将在当前页面重新打开");
  };

  const handleSyncIntervalChange = async (val: string | number) => {
    setSyncInterval(val);
    const num = Number(val);
    if (!isNaN(num) && num >= 1) {
      await setStorageValue(SYNC_INTERVAL, num);
    }
  };

  const handleReset = async () => {
    try {
      setIsResetLoading(true);
      setResetSucceeded(false);
      setResetStatus("正在清空本地数据...");
      await clearAllDatabaseTables();
      setResetStatus("正在清理偏好设置...");
      await browser.storage.local.clear();
      setResetStatus("正在完成重置...");
      setResetSucceeded(true);
      setResetResult("恢复出厂设置成功！");
    } catch (error) {
      console.error("恢复出厂设置失败:", error);
      setResetSucceeded(false);
      setResetResult(error instanceof Error ? error.message : "恢复出厂设置失败，请重试！");
    } finally {
      setIsResetLoading(false);
      setResetStatus("");
      setShowResetResultDialog(true);
      setShowConfirmDialog(false);
    }
  };

  return (
    <div className="mx-auto min-h-screen max-w-6xl bg-white px-6 py-8 pb-20 text-ink dark:bg-night dark:text-night-text">
      <PageHeader
        title="设置"
        description="管理同步策略、界面偏好与本地数据。所有设置都保存在浏览器本地。"
      />
      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
        {/* 左列：数据与存储管理 */}
        <div className="space-y-6">
          <div className="border-b border-line dark:border-night-line pb-2 mb-4">
            <h2 className="text-base font-bold text-ink dark:text-night-text flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-brand" />
              数据与存储管理
            </h2>
          </div>

          <div className="w-full rounded-xl border border-line bg-white dark:border-night-line dark:bg-night-card">
            <div className="flex items-center justify-between gap-4 p-5">
              <div>
                <h3 className="text-base font-medium text-ink dark:text-night-text">首次引导</h3>
                <p className="mt-1 text-xs text-ink-muted dark:text-night-muted">
                  重新查看历史记录和备份功能介绍
                </p>
              </div>
              <button
                type="button"
                onClick={() => void replayFirstRunGuide()}
                className="shrink-0 rounded-lg border border-brand/30 px-3 py-2 text-xs font-medium text-brand-strong transition-colors hover:bg-brand-soft dark:border-brand/30 dark:text-brand dark:hover:bg-brand/10"
              >
                重新查看
              </button>
            </div>
          </div>

          {/* Edge/Chromium 存储保护 */}
          <div className="w-full rounded-xl bg-white dark:bg-night-card shadow-sm border border-line dark:border-night-line">
            <div className="p-5">
              <div className="flex items-start justify-between gap-4 mb-5">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-brand-soft dark:bg-brand/10 text-brand-strong dark:text-brand">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-ink dark:text-night-text mb-1">
                      本地存储保护
                    </h3>
                    <p className="text-sm text-ink-muted dark:text-night-muted">
                      检查 IndexedDB 持久化状态和可用容量
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshStorageHealth(true)}
                  disabled={isCheckingStorage}
                  className="p-2 rounded-lg text-ink-muted dark:text-night-muted hover:text-brand-strong dark:hover:text-brand hover:bg-brand-soft dark:hover:bg-brand/10 transition-colors disabled:opacity-50"
                  title="刷新存储保护状态"
                >
                  <RefreshCw className={`w-4 h-4 ${isCheckingStorage ? "animate-spin" : ""}`} />
                </button>
              </div>

              {storageHealth ? (
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted dark:text-night-muted">扩展存储保护</span>
                    <span
                      className={
                        storageHealth.storageProtected
                          ? "font-medium text-green-600 dark:text-green-400"
                          : "font-medium text-amber-600 dark:text-amber-400"
                      }
                    >
                      {storageHealth.storageProtected ? "已启用" : "未启用"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-ink-muted dark:text-night-muted">保护方式</span>
                    <span className="text-right font-medium text-ink-soft dark:text-night-text">
                      {storageHealth.unlimitedStorageGranted
                        ? "unlimitedStorage 权限"
                        : storageHealth.persisted
                          ? "浏览器持久化存储"
                          : "无"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted dark:text-night-muted">当前使用量</span>
                    <span className="font-medium text-ink-soft dark:text-night-text">
                      {formatStorageSize(storageHealth.usage)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted dark:text-night-muted">历史记录</span>
                    <span className="font-medium text-ink-soft dark:text-night-text">
                      {historyCounts.content} 个内容 / {historyCounts.visit} 次观看
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted dark:text-night-muted">估算配额</span>
                    <span className="font-medium text-ink-soft dark:text-night-text">
                      {formatStorageSize(storageHealth.quota)}
                    </span>
                  </div>

                  {storageHealth.unlimitedStorageGranted && !storageHealth.persisted && (
                    <div className="rounded-lg border border-brand/25 dark:border-brand/20 bg-brand-soft dark:bg-brand/10 px-3 py-2 text-brand-strong dark:text-brand">
                      unlimitedStorage
                      权限已生效。浏览器未单独标记持久化存储不影响扩展存储保护，无需手动授权。
                    </div>
                  )}

                  {!storageHealth.storageProtected && (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-amber-700 dark:text-amber-300">
                      未检测到 unlimitedStorage
                      权限或浏览器持久化存储。请先重新加载扩展，并建议定期导出 JSON 或配置 WebDAV
                      备份。
                    </div>
                  )}

                  {(storageHealth.errors.length > 0 || storageHealthError) && (
                    <div className="rounded-lg border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-red-700 dark:text-red-300">
                      存储状态检测出现异常：
                      {storageHealthError ||
                        storageHealth.errors.map((error) => error.name).join("、")}
                      。建议立即导出 JSON 或检查 WebDAV 备份。
                    </div>
                  )}

                  {storageHealth.lastWarning && (
                    <div className="rounded-lg border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-red-700 dark:text-red-300">
                      最近一次存储写入异常：{storageHealth.lastWarning.name}（
                      {new Date(storageHealth.lastWarning.timestamp).toLocaleString()}
                      ）。建议立即检查备份。
                    </div>
                  )}

                  {historyMigrationSkipped > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
                      数据升级时有 {historyMigrationSkipped}
                      条历史记录因字段不完整未转换为观看事件。原始记录仍保留，建议先导出备份。
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-ink-muted dark:text-night-muted">
                  {isCheckingStorage ? "正在检查存储状态..." : storageHealthError || "暂无存储信息"}
                </p>
              )}
            </div>
          </div>

          {/* 恢复出厂设置 */}
          <div className="w-full rounded-lg bg-white dark:bg-night-card hover:bg-wash dark:hover:bg-night-line/60 border border-transparent dark:border-night-line hover:border-brand/30 dark:hover:border-brand/30 transition-all duration-300 ease-in-out">
            <div className="flex items-center justify-between p-4">
              <div>
                <h3 className="text-lg font-medium text-ink dark:text-night-text">恢复出厂设置</h3>
                <p className="text-sm text-ink-faint dark:text-night-muted">
                  清空应用数据，保留本地备份目录授权
                </p>
              </div>
              <button
                onClick={() => setShowConfirmDialog(true)}
                className="px-4 py-2 text-sm text-red-600 dark:text-red-300 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 border border-red-200 dark:border-red-500/20 rounded-lg transition-colors disabled:opacity-50"
                disabled={isResetLoading}
              >
                恢复出厂
              </button>
            </div>
          </div>
        </div>

        {/* 右列：同步与界面偏好 */}
        <div className="space-y-6">
          <div className="border-b border-line dark:border-night-line pb-2 mb-4">
            <h2 className="text-base font-bold text-ink dark:text-night-text flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-brand" />
              同步与界面偏好
            </h2>
          </div>

          {/* 历史记录自动同步时间间隔 */}
          <div className="w-full rounded-xl bg-white dark:bg-night-card shadow-sm border border-line dark:border-night-line hover:border-brand/30 dark:hover:border-brand/30 transition-colors">
            <div className="flex items-center justify-between p-5">
              <div>
                <h3 className="text-base font-medium text-ink dark:text-night-text">
                  历史记录自动同步时间间隔
                </h3>
                <p className="text-xs text-brand mt-1">单位：分钟</p>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => handleSyncIntervalChange(Number(syncInterval) - 1)}
                  className="w-8 h-8 flex items-center justify-center text-ink-muted dark:text-night-muted bg-wash dark:bg-night-line rounded-full hover:bg-wash dark:hover:bg-night-line/60 transition-colors disabled:opacity-50"
                  disabled={Number(syncInterval) <= 1}
                >
                  -
                </button>
                <input
                  type="number"
                  value={syncInterval}
                  onChange={(e) => handleSyncIntervalChange(e.target.value)}
                  onBlur={() => {
                    const num = Number(syncInterval);
                    if (isNaN(num) || num < 1) {
                      handleSyncIntervalChange(1);
                    }
                  }}
                  className="w-16 text-center text-lg text-ink-soft dark:text-night-text font-mono font-medium bg-transparent border-b border-transparent hover:border-line dark:hover:border-night-line focus:border-brand outline-none transition-colors"
                />
                <button
                  onClick={() => handleSyncIntervalChange(Number(syncInterval) + 1)}
                  className="w-8 h-8 flex items-center justify-center text-white bg-brand rounded-full hover:bg-brand-strong transition-colors shadow-sm"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-white p-5 shadow-sm dark:border-night-line dark:bg-night-card">
            <div>
              <h3
                id="visit-sync-title"
                className="text-base font-medium text-ink dark:text-night-text"
              >
                按观看同步
              </h3>
              <p
                id="visit-sync-description"
                className="mt-1 text-xs leading-5 text-ink-muted dark:text-night-muted"
              >
                开启后，同步时会分别保存不同时间的观看记录，历史页可切换「按视频」和「按观看」。关闭后只更新和显示每个视频的最新记录，已有观看记录会保留，重新开启后可查看。
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-labelledby="visit-sync-title"
              aria-describedby="visit-sync-description"
              aria-checked={syncVisits}
              onClick={() => void handleSyncVisitsChange(!syncVisits)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
                syncVisits ? "bg-brand" : "bg-ink-faint/40 dark:bg-night-line"
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${syncVisits ? "translate-x-[22px]" : "translate-x-0.5"}`}
              />
            </button>
          </div>

          {/* 同步删除：插件 -> B站 */}
          <div className="w-full rounded-xl bg-white dark:bg-night-card shadow-sm border border-line dark:border-night-line hover:border-brand/30 dark:hover:border-brand/30 transition-colors">
            <div className="flex items-center justify-between p-5">
              <div className="pr-4">
                <h3 className="text-base font-medium text-ink dark:text-night-text">
                  同步删除：插件 -&gt; B站
                </h3>
                <p className="text-xs text-ink-faint dark:text-night-muted mt-1">
                  删除本地记录时同步删除B站记录
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={isSyncDelete}
                  onChange={handleSyncDeleteChange}
                />
                <div className="w-11 h-6 bg-ink-faint/40 dark:bg-night-line peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-line dark:after:border-night-line after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand"></div>
              </label>
            </div>
          </div>

          {/* 同步删除：B站 -> 插件 */}
          <div className="w-full rounded-xl bg-white dark:bg-night-card shadow-sm border border-line dark:border-night-line hover:border-brand/30 dark:hover:border-brand/30 transition-colors">
            <div className="flex items-center justify-between p-5">
              <div className="pr-4">
                <h3 className="text-base font-medium text-ink dark:text-night-text">
                  同步删除：B站 -&gt; 插件
                </h3>
                <p className="text-xs text-ink-faint dark:text-night-muted mt-1">
                  B站删记录时同步删除该内容的全部本地观看记录
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={isSyncDeleteFromBilibili}
                  onChange={handleSyncDeleteFromBilibiliChange}
                />
                <div className="w-11 h-6 bg-ink-faint/40 dark:bg-night-line peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-line dark:after:border-night-line after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand"></div>
              </label>
            </div>
          </div>

          {/* 历史记录加载方式 */}
          <div className="w-full rounded-xl bg-white dark:bg-night-card shadow-sm border border-line dark:border-night-line">
            <div className="p-5">
              <h3 className="text-lg font-bold text-ink dark:text-night-text mb-1">
                历史记录加载方式
              </h3>
              <p className="text-sm text-ink-muted dark:text-night-muted mb-6">
                控制历史记录页面的数据加载方式
              </p>

              <div className="flex gap-6">
                {(
                  [
                    { value: "pagination", label: "分页加载" },
                    { value: "scroll", label: "下拉加载" },
                  ] as const
                ).map((option) => (
                  <label
                    key={option.value}
                    className="flex items-center gap-2 cursor-pointer group"
                  >
                    <input
                      type="radio"
                      name="historyLoadMode"
                      value={option.value}
                      checked={historyLoadMode === option.value}
                      onChange={async () => {
                        setHistoryLoadMode(option.value);
                        await setStorageValue(HISTORY_LOAD_MODE, option.value);
                      }}
                      className="w-4 h-4 text-brand-strong focus:ring-brand border-line dark:border-night-line transition-all cursor-pointer"
                    />
                    <span className="text-sm text-ink-soft dark:text-night-muted group-hover:text-brand-strong dark:group-hover:text-brand transition-colors">
                      {option.label}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* 界面管理 */}
          <div className="w-full rounded-xl bg-white dark:bg-night-card shadow-sm border border-line dark:border-night-line">
            <div className="p-5">
              <h3 className="text-lg font-bold text-ink dark:text-night-text mb-1">界面管理</h3>
              <p className="text-sm text-ink-muted dark:text-night-muted mb-6">
                自定义界面显示与交互
              </p>

              <div className="flex flex-col gap-4">
                <div>
                  <label className="text-sm font-medium text-ink-soft dark:text-night-muted block mb-3">
                    日期选择方式
                  </label>
                  <div className="flex gap-6">
                    <label className="flex items-center gap-2 cursor-pointer group">
                      <input
                        type="radio"
                        name="dateSelectionMode"
                        value="range"
                        checked={dateSelectionMode === "range"}
                        onChange={async () => {
                          setDateSelectionMode("range");
                          await setStorageValue(DATE_SELECTION_MODE, "range");
                        }}
                        className="w-4 h-4 text-brand-strong focus:ring-brand border-line dark:border-night-line transition-all cursor-pointer"
                      />
                      <span className="text-sm text-ink-soft dark:text-night-muted group-hover:text-brand-strong dark:group-hover:text-brand transition-colors">
                        范围选择 (起始 - 结束)
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer group">
                      <input
                        type="radio"
                        name="dateSelectionMode"
                        value="single"
                        checked={dateSelectionMode === "single"}
                        onChange={async () => {
                          setDateSelectionMode("single");
                          await setStorageValue(DATE_SELECTION_MODE, "single");
                        }}
                        className="w-4 h-4 text-brand-strong focus:ring-brand border-line dark:border-night-line transition-all cursor-pointer"
                      />
                      <span className="text-sm text-ink-soft dark:text-night-muted group-hover:text-brand-strong dark:group-hover:text-brand transition-colors">
                        单日选择 (点选日期)
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 侧边栏菜单管理 */}
          <div className="w-full rounded-xl bg-white dark:bg-night-card shadow-sm border border-line dark:border-night-line">
            <div className="p-5">
              <h3 className="text-lg font-bold text-ink dark:text-night-text mb-1">
                侧边栏菜单管理
              </h3>
              <p className="text-sm text-ink-muted dark:text-night-muted mb-6">
                选择需要隐藏并禁用的菜单项
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                {[
                  "概览",
                  "收藏夹",
                  "合集",
                  "AI探索",
                  "听歌",
                  "云同步",
                  "数据备份",
                  "关于",
                  "反馈",
                ].map((title) => (
                  <Checkbox
                    key={title}
                    label={`隐藏${title}`}
                    checked={hiddenMenus.includes(title)}
                    onChange={(checked) => toggleHiddenMenu(title, checked)}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 确认弹窗 */}
      {/* ... (Dialog code) ... */}
      {showConfirmDialog && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-night-card p-6 rounded-xl shadow-xl max-w-sm w-full mx-4 border border-transparent dark:border-night-line">
            <h3 className="text-lg font-bold text-ink dark:text-night-text mb-2">
              确认清空应用数据？
            </h3>
            <div className="mb-6 space-y-2 text-sm leading-relaxed text-ink-soft dark:text-night-muted">
              <p>
                此操作将<span className="font-medium text-red-600 dark:text-red-400">永久删除</span>
                本地保存的历史记录、喜欢的音乐、收藏夹、收藏资源、订阅合集和合集视频，并清空所有偏好设置。
              </p>
              <p className="text-ink-muted dark:text-night-muted">
                已选择的本地备份目录授权和目录中的备份文件会保留。
              </p>
            </div>
            {isResetLoading && (
              <p className="text-brand-strong mb-4 text-sm animate-pulse">{resetStatus}</p>
            )}
            <div className="flex justify-end space-x-3">
              <button
                onClick={() => setShowConfirmDialog(false)}
                className="px-4 py-2 text-sm text-ink-soft dark:text-night-muted hover:bg-wash dark:hover:bg-night-line/60 rounded-lg transition-colors"
                disabled={isResetLoading}
              >
                取消
              </button>
              <button
                onClick={handleReset}
                className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors shadow-sm"
                disabled={isResetLoading}
              >
                永久删除应用数据
              </button>
            </div>
          </div>
        </div>
      )}

      {showResetResultDialog && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white dark:bg-night-card p-6 rounded-xl shadow-xl max-w-sm w-full mx-4 text-center border border-transparent dark:border-night-line">
            <div className="w-12 h-12 bg-brand-soft dark:bg-brand/10 text-brand-strong dark:text-brand rounded-full flex items-center justify-center mx-auto mb-4">
              <Check size={24} />
            </div>
            <p className="text-lg text-ink dark:text-night-text mb-6 font-medium">{resetResult}</p>
            <button
              onClick={() => {
                setShowResetResultDialog(false);
                if (resetSucceeded) window.location.reload();
              }}
              className="w-full px-4 py-2.5 bg-brand text-white rounded-lg hover:bg-brand-strong transition-colors font-medium"
            >
              {resetSucceeded ? "确定并重新加载" : "确定"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
