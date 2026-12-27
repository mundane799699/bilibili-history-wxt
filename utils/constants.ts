export const IS_SYNC_DELETE = "isSyncDelete";
export const IS_SYNC_DELETE_FROM_BILIBILI = "isSyncDeleteFromBilibili";

export const HAS_FULL_SYNC = "hasFullSync";
export const HAS_FULL_FAV_SYNC = "hasFullFavSync";

export const HISTORY_LAST_SYNC = "lastSync";

export const SYNC_INTERVAL = "syncInterval";

export const SYNC_TIME_REMAIN = "syncTimeRemain";

export const FAV_AUTO_SYNC_ENABLED = "favAutoSyncEnabled"; // auto favorites sync switch, default false
export const FAV_SYNC_INTERVAL = "favSyncInterval"; // 单位：分钟，默认 60*24 (1天)
export const FAV_SYNC_TIME_REMAIN = "favSyncTimeRemain"; // 单位：分钟
export const FAVORITE_FOLDER_SYNC_PROGRESS = "favoriteFolderSyncProgress";
export const ALL_FAVORITE_FOLDERS_SYNC_PROGRESS = "allFavoriteFoldersSyncProgress";

export const HIDDEN_MENUS = "hiddenMenus"; // Array of hidden titles
export const SIDEBAR_COLLAPSED = "sidebarCollapsed"; // 侧边栏是否折叠为图标栏
export const DATE_SELECTION_MODE = "date_selection_mode";
export const GRID_COLUMNS = "gridColumns";
// history page load mode: "pagination" | "scroll", default "pagination"
export const HISTORY_LOAD_MODE = "history_load_mode";
// page size for the history page pagination mode, default 100
export const HISTORY_PAGE_SIZE = "history_page_size";
// history list semantics: "content" keeps one latest row per item; "visit" shows observed views
export const HISTORY_DISPLAY_MODE = "history_display_mode";
// 从 B 站同步时额外保存每次观看，默认关闭。与列表显示方式独立。
export const HISTORY_VISIT_SYNC_ENABLED = "history_visit_sync_enabled";
// whether the history page search and filter row is expanded, default true
export const HISTORY_TOOLBAR_EXPANDED = "history_toolbar_expanded";
// newest API view_at from the last complete history sync
export const HISTORY_SYNC_WATERMARK_VIEW_AT = "history_sync_watermark_view_at";
export const HISTORY_EVENT_MIGRATION_REPORT = "history_event_migration_report";
export const HISTORY_LEGACY_TOMBSTONES_MIGRATED = "history_legacy_tombstones_migrated";
export const LAST_SEEN_UPDATE_VERSION = "lastSeenUpdateVersion";
export const STORAGE_LAST_WARNING = "storageLastWarning";
export const BACKUP_REMINDER_LAST_DISMISSED_AT = "backupReminderLastDismissedAt";
export const BACKUP_LAST_EXPORT_AT = "backupLastExportAt";
export const MANUAL_BACKUP_ITEMS = "manualBackupItems";
export const FIRST_RUN_GUIDE_COMPLETED = "firstRunGuideCompleted";

// 历史记录本地目录自动备份
export const LOCAL_HISTORY_BACKUP_ALARM = "localHistoryBackup";
export const LOCAL_HISTORY_BACKUP_ENABLED = "localHistoryBackupEnabled";
export const LOCAL_HISTORY_BACKUP_ITEMS = "localHistoryBackupItems";
export const LOCAL_HISTORY_BACKUP_INTERVAL_HOURS = "localHistoryBackupIntervalHours";
export const LOCAL_HISTORY_BACKUP_RETENTION_COUNT = "localHistoryBackupRetentionCount";
export const LOCAL_HISTORY_BACKUP_DIRECTORY_NAME = "localHistoryBackupDirectoryName";
export const LOCAL_HISTORY_BACKUP_LAST_ATTEMPT_AT = "localHistoryBackupLastAttemptAt";
export const LOCAL_HISTORY_BACKUP_LAST_SUCCESS_AT = "localHistoryBackupLastSuccessAt";
export const LOCAL_HISTORY_BACKUP_LAST_FILE_NAME = "localHistoryBackupLastFileName";
export const LOCAL_HISTORY_BACKUP_LAST_RECORD_COUNT = "localHistoryBackupLastRecordCount";
export const LOCAL_HISTORY_BACKUP_LAST_CONTENT_COUNT = "localHistoryBackupLastContentCount";
export const LOCAL_HISTORY_BACKUP_LAST_ERROR = "localHistoryBackupLastError";
export const LOCAL_HISTORY_BACKUP_LAST_CLEANUP_WARNING = "localHistoryBackupLastCleanupWarning";
export const LOCAL_HISTORY_BACKUP_NEEDS_PERMISSION = "localHistoryBackupNeedsPermission";
export const DEFAULT_LOCAL_HISTORY_BACKUP_INTERVAL_HOURS = 24;
export const DEFAULT_LOCAL_HISTORY_BACKUP_RETENTION_COUNT = 30;

// 云同步：会员自动上传历史记录
export const CLOUD_AUTO_UPLOAD_ENABLED = "cloudAutoUploadEnabled"; // 默认 true，仅有效会员生效
export const CLOUD_AUTO_UPLOAD_LAST_CHECK = "cloudAutoUploadLastCheck"; // 上次后台检查时间戳，用于控制每小时一次
export const CLOUD_AUTO_UPLOAD_INTERVAL_MINUTES = 60;

// WebDAV 同步相关
export const WEBDAV_CONFIG = "webdavConfig";
export const WEBDAV_LAST_SYNC = "webdavLastSync";
export const WEBDAV_AUTO_SYNC_ENABLED = "webdavAutoSyncEnabled";
export const WEBDAV_AUTO_SYNC_INTERVAL = "webdavAutoSyncInterval"; // 单位：分钟，默认 30
export const WEBDAV_SYNC_ITEMS = "webdavSyncItems"; // 勾选的同步数据项，页面与后台自动同步共用
export const WEBDAV_TRANSFER_STATE = "webdavTransferState"; // 自动同步记录的远端文件指纹与内容哈希，用于跳过未变化的文件

/** 各数据项是否参与备份，新配置默认全部选中 */
export const DEFAULT_WEBDAV_SYNC_ITEMS = {
  history: true,
  likedMusic: true,
  favFolders: true,
  favResources: true,
  subscribedCollections: true,
  subscribedCollectionResources: true,
};

export type BackupItems = typeof DEFAULT_WEBDAV_SYNC_ITEMS;
export type BackupItemKey = keyof BackupItems;
export type WebDavSyncItems = BackupItems;
export type WebDavSyncKey = BackupItemKey;

/** 本地目录备份默认仅包含历史记录，用户可在备份页调整 */
export const DEFAULT_LOCAL_HISTORY_BACKUP_ITEMS: BackupItems = {
  history: true,
  likedMusic: false,
  favFolders: false,
  favResources: false,
  subscribedCollections: false,
  subscribedCollectionResources: false,
};

export const OPENAI_API_KEY = "openaiApiKey";
export const OPENAI_BASE_URL = "openaiBaseUrl";
export const OPENAI_MODEL = "openaiModel";
export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
export const AI_SEARCH_HISTORY = "aiSearchHistory";

// WebDAV 双向同步时本地已删除历史记录的墓碑集合，用于阻止远端旧数据复活
export const DELETED_HISTORY_IDS = "deletedHistoryIds";

// "light" | "dark"
export const THEME_MODE = "themeMode";
// 音乐播放器音量（0-1），两个音乐页面共用
export const MUSIC_VOLUME = "musicVolume";
// 静音前的音量，用于取消静音时恢复
export const MUSIC_VOLUME_BEFORE_MUTE = "musicVolumeBeforeMute";
// 迷你播放条被拖拽后的位置 { x, y }（视口像素坐标），null 表示默认的底部居中
export const MINI_PLAYER_POSITION = "miniPlayerPosition";

/**
 * 侧边栏订阅引导被关闭时所处的登录会话标识。
 * 只对当前这次登录生效，用户下次登录（会话变化）会重新展示。
 */
export const SUBSCRIBE_PROMO_DISMISSED_FOR = "subscribePromoDismissedFor";

// 视频备份到百度网盘：任务队列（VideoBackupTask[]）
export const VIDEO_BACKUP_TASKS = "videoBackupTasks";
// 百度网盘中的备份目录，默认 DEFAULT_VIDEO_BACKUP_DIR
export const VIDEO_BACKUP_DIR = "videoBackupDir";
export const DEFAULT_VIDEO_BACKUP_DIR = "/B站视频备份";
// 视频编码偏好："avc" | "hevc" | "av1"，默认 avc（兼容性最好）
export const VIDEO_BACKUP_CODEC = "videoBackupCodec";
// 视频页是否显示「备份该视频」按钮，默认 true
export const VIDEO_BACKUP_BUTTON_ENABLED = "videoBackupButtonEnabled";

export const UPDATE_HISTORY = [
  {
    date: "2026-12-27",
    version: "2.4.0",
    changes: [
      "新增“概览”与年度数据分析页面：支持按全部时间或指定年份查看观看趋势、活跃热力图、时段作息、完播率、常看 UP 主排行、内容分布与反复重看视频，点击可直达对应历史筛选；设置页支持隐藏该菜单",
      "云同步新增“从云端取回”历史记录功能，支持实时进度展示、随时取消以及与本地记录智能合并；同步数据补全观看进度、视频时长和收藏状态",
      "优化历史记录增量同步与分页加载性能，手动和定时 WebDAV 同步统一按文件变化检测跳过未变更文件",
      "设置页新增“按观看同步”开关：默认仅记录每个视频的最新观看，开启后可分别保存不同时间的多次观看并在历史页切换查看，关闭时保留已有记录",
      "修复听歌页面的搜索和音频加载失败问题：优先选择高码率音频并支持失败切换备用线路，同时限定请求头规则仅作用于扩展自身，不再影响 B 站网页原生视频播放",
      "修复本地目录自动备份在目录权限失效时的处理：权限失效后暂停自动备份，重新授权后自动补做已到期的备份；同时修复数据备份页周期下拉选项被裁剪的问题",
      "关于页“官网”新增国内访问地址（bilibilihistory.mundane.ink）",
    ],
  },
  {
    date: "2026-11-28",
    version: "2.3.4",
    changes: [
      "修复较大视频（约 2GB 左右）备份到百度网盘时报 “The requested file could not be read…” 失败的问题：下载内容改为暂存到磁盘临时文件，不再受浏览器内存限制",
      "视频备份失败时显示失败的环节和中文原因，例如磁盘空间不足时会提示清理后重试",
      "“备份该视频”按钮直接放进视频页工具栏（稿件举报左边），滚动页面时不再偏离位置",
    ],
  },
  {
    date: "2026-11-11",
    version: "2.3.3",
    changes: [
      "修复小屏幕或高缩放比例下版本更新弹窗过高、关闭按钮被挤出屏幕导致无法关闭的问题",
      "版本更新弹窗只会弹出一次，刷新页面后不再重复出现；支持按 Esc 或点击空白处关闭",
    ],
  },
  {
    date: "2026-11-10",
    version: "2.3.2",
    changes: [
      "修复视频页链接为 av 号时（如使用 bv2av 等脚本）不显示“备份该视频”按钮的问题",
      "稍后再看、收藏夹“播放全部”的连播页也支持备份当前视频",
    ],
  },
  {
    date: "2026-11-09",
    version: "2.3.1",
    changes: ["修复视频标题含 emoji 时备份到百度网盘失败（提示“文件或目录名不合法”）的问题"],
  },
  {
    date: "2026-11-08",
    version: "2.3.0",
    changes: [
      "新增视频备份到百度网盘：在 B 站视频页一键备份当前视频，以账号可用的最高画质下载并合成为 MP4 后上传，新增“视频备份”管理页和使用教程",
      "会员新增自动上传历史记录到云端，可在云同步页开关，默认开启",
      "同步历史记录时实时显示进度，包括已拉取和新增条数、扫描页数以及已回溯到的时间",
      "音乐播放在切换菜单时不再中断，新增可拖拽的全局迷你播放条",
      "“我喜欢的音乐”新增音量调节和静音，并修复音频随机无法播放（403）的问题",
      "侧边栏支持折叠为图标栏，折叠状态自动记住",
      "界面全面改版，与官网视觉保持一致；侧边栏菜单分组，云同步页展示会员方案与有效期",
      "首次安装后直接打开历史记录页面，历史记录自动同步间隔默认改为 30 分钟，双向同步删除默认开启",
      "修复插件一直显示“未登录”的问题",
      "修复 Firefox 重启后定时同步任务失效的问题",
      "更新赞赏名单",
    ],
  },
  {
    date: "2026-10-29",
    version: "2.2.4",
    changes: [
      "云同步服务迁移至国内服务器，登录和云同步速度更快",
      "登录入口从侧边栏移到云同步页面",
      "数据备份拆分为“本地目录”“WebDAV”“JSON 文件”三个子菜单，WebDAV 设置合并为一张卡片，页面更清晰",
      "WebDAV 自动同步只传输有变化的文件，并不再重复上传旧格式的历史记录文件，大幅减少坚果云等服务的流量消耗",
      "WebDAV 自动同步间隔新增每 3 天、7 天和 14 天选项",
      "加宽侧边栏，修复菜单文字换行的问题，并统一备份页面的粉色主题",
      "修复 WebDAV 自动同步开关打开后圆点不移动的问题",
    ],
  },
  {
    date: "2026-09-13",
    version: "2.2.3",
    changes: ["修复历史记录页面的分类筛选和日期选择弹层无法显示的问题"],
  },
  {
    date: "2026-09-12",
    version: "2.2.2",
    changes: [
      "修复删除页面中下部历史记录后自动回到顶部的问题，连续删除时无需反复滚动",
      "优化历史记录页面的视觉层级与交互体验，完善加载、错误、空状态、分页和日期筛选操作",
      "历史记录页新增搜索与筛选区域折叠功能，并自动记住上次的展开状态",
      "优化数据备份页面的视觉层级与交互状态，统一本地目录、WebDAV 和 JSON 备份体验",
      "本地目录自动备份支持自由选择历史记录、音乐、收藏和合集数据，默认仅备份历史记录",
      "完善备份文件兼容性，支持恢复任意数据组合，并修复恢复出厂设置后历史页面卡在加载状态的问题",
      "恢复出厂设置改为清空业务数据和本地配置，同时保留本地备份目录授权及已有备份文件",
      "更新赞赏名单",
    ],
  },
  {
    date: "2026-09-09",
    version: "2.2.1",
    changes: [
      "移除按视频删除历史记录时的二次确认弹窗，恢复快捷删除体验",
      "修复订阅合集首次同步未发起请求、导致合集列表为空的问题，并优化本地缓存加载逻辑",
    ],
  },
  {
    date: "2026-09-08",
    version: "2.2.0",
    changes: [
      "历史记录支持在“按视频”和“按观看次数”之间切换，支持了同一视频在不同时间观看算作多条记录",
      "优化增量同步边界判断，使用观看时间水位跨页扫描，避免重看已有视频时漏记新的观看记录",
      "完善历史删除语义，可单独删除某次本地观看，并通过删除墓碑防止备份同步后旧记录复活",
      "升级 JSON、本地目录和 WebDAV 历史备份格式，完整保留多次观看记录并兼容旧版数据",
    ],
  },
  {
    date: "2026-08-20",
    version: "2.1.5",
    changes: [
      "统一将“自动/手动备份”更名为“数据备份”，并修复本地备份周期和保留份数下拉列表被裁切、无法滚动的问题",
      "统一视频时长格式，听歌搜索结果中的时长支持补齐前导零显示",
      "设置页面新增隐藏 AI 探索选项，支持控制侧边栏 AI 探索菜单的显示状态",
    ],
  },
  {
    date: "2026-08-16",
    version: "2.1.4",
    changes: [
      "优化收藏夹同步与管理：支持清空本地收藏、删除本地收藏夹，并增强全部收藏夹同步进度、失败重试及中断续传",
      "单个收藏夹触发 B 站访问风控后支持保存进度、显示冷却倒计时并从断点继续同步",
      "历史记录和收藏夹页面的主题强调色调整为粉色，统一相关弹窗与操作反馈样式",
      "修复历史记录同步循环和分页异常；WebDAV 使用删除墓碑阻止已删记录复活，并加密保存连接凭据",
      "完善 WebDAV、本地目录和 JSON 备份中心，支持选择备份数据范围并新增首次使用引导",
      "AI 语义探索支持自定义 OpenAI 兼容接口和模型，并兼容流式与非流式响应",
      "增强订阅合集、云同步、恢复出厂设置及听歌登录态等功能的稳定性",
    ],
  },
  {
    date: "2026-08-04",
    version: "2.1.3",
    changes: ["修复同步历史记录一直卡在同步进行中的bug"],
  },
  {
    date: "2026-08-03",
    version: "2.1.2",
    changes: [
      "设置页面新增历史记录本地自动备份：支持选择备份目录、设置备份周期和保留份数，并可随时立即备份",
    ],
  },
  {
    date: "2026-08-03",
    version: "2.1.1",
    changes: ["优化数据备份提醒：改为每 7 天显示一次，并支持在弹窗中直接导出历史记录 JSON"],
  },
  {
    date: "2026-08-02",
    version: "2.1.0",
    changes: [
      "精简同步状态界面，优化历史记录同步响应处理",
      "历史记录页面新增手动增量/全量同步，并将加载方式和每行列数整合至视图设置",
      "收藏夹支持按文件夹手动增量/全量同步",
      "增强 IndexedDB 存储保护，新增存储状态、容量与写入异常提示",
      "收藏夹支持一键增量/全量同步全部文件夹，并展示各文件夹同步结果",
      "默认关闭“B站删除记录时同步删除本地记录”，降低本地历史记录误删风险",
      "后台同步去掉自动同步收藏夹的逻辑",
      "定期弹出数据备份提示，提醒用户备份历史记录，防止丢失",
    ],
  },
  {
    date: "2026-07-20",
    version: "2.0.0",
    changes: [
      "历史记录页面支持分页加载和下拉加载，支持切换",
      "新增订阅合集管理",
      "优化webdav数据管理",
    ],
  },
  {
    date: "2026-07-08",
    version: "1.9.9",
    changes: [
      "增加赞赏名单",
      "为 DNR 规则 8 增加 initiatorDomains 限制发起方, 避免误伤 www 页搜索 API",
      "设置页增加自动同步收藏夹控制开关，开启以后插件才会在后台定时自动同步收藏夹数据",
    ],
  },
  {
    date: "2026-05-03",
    version: "1.9.8",
    changes: ["增加白天/黑夜模式", "增加更新特性的弹窗", "增加赞赏入口"],
  },
  {
    date: "2026-03-14",
    version: "1.9.7",
    changes: [
      "新增 AI语义探索 功能，输入API Key即可模糊寻找遗忘历史记录",
      "优化收藏夹同步机制为增量同步（按需重试机制），大幅减少API请求",
      "新增收藏夹界面专属深度搜索栏，支持实时检索（标题、UP主、AV/BV号等）",
      "优化标签UI：添加“已收藏”标志并重构历史徽章位置",
    ],
  },
  {
    date: "2026-03-02",
    version: "1.9.6",
    changes: ["新增WebDAV同步功能", "优化部分UI"],
  },
  {
    date: "2026-02-26",
    version: "1.9.5",
    changes: ["修复搜索音乐时搜索失败的问题"],
  },
  {
    date: "2026-02-23",
    version: "1.9.4",
    changes: [
      "修复更新插件后历史记录丢失的问题",
      "新增历史记录列数自定义调节功能",
      "修复多个TypeScript类型错误",
      "修复HMR 重载后就会复现历史记录页面无法滚动的bug",
    ],
  },
  {
    date: "2026-02-23",
    version: "1.9.3",
    changes: ["修复滚动加载更多却没有加载更多的bug", "历史记录的列数根据屏幕适配"],
  },
  {
    date: "2026-02-14",
    version: "1.9.2",
    changes: [
      "历史记录页面支持AV号搜索",
      "新增日期选择模式（范围选择/单日点击）",
      "修复切换筛选时无法刷新的问题",
      "添加观看进度显示",
      "添加搜索选项选择",
    ],
  },
  {
    date: "2026-02-05",
    version: "1.9.1",
    changes: [
      "历史记录搜索支持BV号搜索",
      "优化部分UI",
      "新增可隐藏并禁用侧边栏功能",
      "新增可视化同步进度条",
    ],
  },
  {
    date: "2026-02-02",
    version: "1.9.0beta",
    changes: [
      "历史记录支持按类型筛选",
      "收藏夹支持自动清理已取消收藏的内容",
      "收藏夹支持保留已失效视频的元数据",
      "收藏夹增加分页功能",
      "优化UI界面",
    ],
  },
  {
    date: "2025-11-10",
    version: "1.8.8",
    changes: ["同步删除：插件 -> B站, 不需要打开b站标签页"],
  },
  {
    date: "2025-10-22",
    version: "1.8.7",
    changes: ["修复播放模式的bug"],
  },
  {
    date: "2025-10-21",
    version: "1.8.6",
    changes: ["听歌页面增加随机播放和单曲循环功能"],
  },
  {
    date: "2025-10-16",
    version: "1.8.5",
    changes: ["修复了部分歌不能听的问题"],
  },
  {
    date: "2025-09-18",
    version: "1.8.4",
    changes: ["修复了部分歌不能听的问题"],
  },
  {
    date: "2025-09-16",
    version: "1.8.3",
    changes: ["修复了不能上传b站视频的bug"],
  },
  {
    date: "2025-09-14",
    version: "1.8.0",
    changes: ["增加听歌功能，超级棒！！！"],
  },
  {
    date: "2025-07-09",
    version: "1.7.2",
    changes: [
      "支持在B站网页端删除历史记录时同步删除插件历史记录",
      "修复刷新按钮不刷新总记录数的bug",
    ],
  },
  {
    date: "2025-06-28",
    version: "1.7.1",
    changes: ["优化云同步功能(正式启用)", "显示历史记录总数", "优化关于和反馈页面"],
  },
  {
    date: "2025-06-15",
    version: "1.7.0",
    changes: ["增加云同步功能(测试阶段)", "pop中可选择增量同步或者全量同步", "优化菜单项"],
  },
  {
    date: "2025-05-30",
    version: "1.6.2",
    changes: ["修复了旧版本专栏的跳转", "间隔时间可以手动输入"],
  },
  {
    date: "2025-05-28",
    version: "1.6.1",
    changes: ["日期选择增加+、-按钮"],
  },
  {
    date: "2025-05-24",
    version: "1.6.0",
    changes: ["代码开源", "增加设置自动同步时间间隔功能"],
  },
  {
    date: "2025-05-22",
    version: "1.5.0",
    changes: ["修改导出功能，增加导入功能"],
  },
  {
    date: "2025-05-18",
    version: "1.4.2",
    changes: ["修复了打开浏览器历史页面跳转到插件页面的问题"],
  },
  {
    date: "2025-05-18",
    version: "1.4.1",
    changes: ["修复了1.4.0版本引入的视频跳转的bug"],
  },
  {
    date: "2025-05-18",
    version: "1.4.0",
    changes: ["修复了番剧和课堂的跳转", "侧边栏添加了更新日志和反馈"],
  },
] as const;
