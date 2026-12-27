import { markAllHistoryAsUnuploaded } from "@/utils/db";
import { downloadCloudHistory, type CloudDownloadProgress } from "@/utils/cloudDownload";
import { isQuotaMessage, uploadPendingHistory } from "@/utils/cloudUpload";
import { CLOUD_AUTO_UPLOAD_ENABLED } from "@/utils/constants";
import { getStorageValue, setStorageValue } from "@/utils/storage";
import { toast } from "react-hot-toast";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUserStore } from "@/utils/store";
import { LoginModal } from "@/components/LoginModal";
import { UserInfo } from "@/components/UserInfo";
import { SubscribePromo } from "@/components/SubscribePromo";
import { CloudTransferModal, type CloudTransferStatus } from "@/components/CloudTransferModal";
import {
  getMembershipStatus,
  isMembershipValid,
  type MembershipStatus,
} from "@/services/membership";
import { Card, CardTitle, PageHeader, Button } from "@/components/ui/Primitives";
import { DownloadCloud, ExternalLink, RotateCcw, Sparkles, UploadCloud } from "lucide-react";

interface DownloadModalState {
  isOpen: boolean;
  status: CloudTransferStatus;
  isCancelling: boolean;
  totalCount: number;
  fetchedCount: number;
  mergedCount: number;
  skippedCount: number;
  currentPage: number;
  totalPages: number;
  message: string;
}

const INITIAL_DOWNLOAD_STATE: DownloadModalState = {
  isOpen: false,
  status: "running",
  isCancelling: false,
  totalCount: 0,
  fetchedCount: 0,
  mergedCount: 0,
  skippedCount: 0,
  currentPage: 0,
  totalPages: 0,
  message: "",
};

const buildDownloadFinishedState = (
  result: CloudDownloadProgress,
): Pick<DownloadModalState, "status" | "message"> => {
  if (result.cancelled) {
    const message =
      result.mergedCount > 0
        ? `已取消取回，此前合并的 ${result.mergedCount.toLocaleString()} 条记录已保存在本地，可随时重新取回。`
        : "已取消取回。";
    return { status: "cancelled", message };
  }
  if (result.errorMessage) {
    const message =
      result.mergedCount > 0
        ? `${result.errorMessage}（已合并的 ${result.mergedCount.toLocaleString()} 条记录已保存）`
        : result.errorMessage;
    return { status: "error", message };
  }
  return { status: "success", message: "" };
};

const getDownloadStatusCopy = (downloadInfo: DownloadModalState) => {
  if (downloadInfo.status === "running") {
    const hint =
      downloadInfo.totalPages > 0
        ? `正在处理第 ${downloadInfo.currentPage} / ${downloadInfo.totalPages} 页，请不要关闭此页面`
        : "正在连接云端并获取记录，请稍候";
    return { title: "正在从云端取回…", hint };
  }
  if (downloadInfo.status === "cancelled") {
    return { title: "已取消取回", hint: undefined };
  }
  if (downloadInfo.status === "error") {
    return { title: "取回失败", hint: undefined };
  }
  const hint =
    downloadInfo.mergedCount === 0
      ? "本地历史记录已是最新，无需更新"
      : `已将 ${downloadInfo.mergedCount.toLocaleString()} 条云端记录合并到本地`;
  return { title: "取回成功", hint };
};

const CloudSync = () => {
  const navigate = useNavigate();
  const { userInfo, setUserInfo } = useUserStore();
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [membership, setMembership] = useState<MembershipStatus | null>(null);
  const isMember = Boolean(membership?.active);
  const [autoUploadEnabled, setAutoUploadEnabled] = useState(true);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    getStorageValue(CLOUD_AUTO_UPLOAD_ENABLED, true).then(setAutoUploadEnabled);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      downloadAbortRef.current?.abort();
    };
  }, []);

  const handleAutoUploadToggle = async (enabled: boolean) => {
    setAutoUploadEnabled(enabled);
    await setStorageValue(CLOUD_AUTO_UPLOAD_ENABLED, enabled);
  };

  // Refetch membership status whenever login state changes (e.g. after logging in on website).
  useEffect(() => {
    let isActive = true;
    setMembership(null);
    getMembershipStatus()
      .then((status) => {
        if (isActive) setMembership(status);
      })
      .catch(() => {});
    return () => {
      isActive = false;
    };
  }, [userInfo?.id]);
  const [uploadInfo, setUploadInfo] = useState({
    isUploading: false,
    isOpen: false,
    totalCount: 0,
    successCount: 0,
    failedCount: 0,
    message: "",
  });
  const [downloadInfo, setDownloadInfo] = useState<DownloadModalState>(INITIAL_DOWNLOAD_STATE);

  const isDownloading = downloadInfo.isOpen && downloadInfo.status === "running";
  const isTransferring = uploadInfo.isUploading || isDownloading;

  const handleUpload = async () => {
    if (!userInfo) {
      setShowLoginModal(true);
      return;
    }
    if (isTransferring) return;

    try {
      const result = await uploadPendingHistory((progress) =>
        setUploadInfo({
          isUploading: true,
          isOpen: true,
          totalCount: progress.totalCount,
          successCount: progress.successCount,
          failedCount: progress.failedCount,
          message: progress.stopMessage,
        }),
      );
      if (result.totalCount === 0) toast.success("没有需要上传的数据");
    } catch (error) {
      console.error("上传数据失败:", error);
    } finally {
      setUploadInfo((prev) => ({ ...prev, isUploading: false }));
    }
  };

  const handleDownload = async () => {
    if (!userInfo) {
      setShowLoginModal(true);
      return;
    }
    if (isTransferring) return;

    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloadInfo({ ...INITIAL_DOWNLOAD_STATE, isOpen: true });

    try {
      const result = await downloadCloudHistory({
        signal: controller.signal,
        onProgress: (progress) => {
          if (!isMountedRef.current) return;
          setDownloadInfo((prev) => ({
            ...prev,
            totalCount: progress.totalCount,
            fetchedCount: progress.fetchedCount,
            mergedCount: progress.mergedCount,
            skippedCount: progress.skippedCount,
            currentPage: progress.currentPage,
            totalPages: progress.totalPages,
          }));
        },
      });

      if (!isMountedRef.current) return;

      if (result.unauthorized) {
        setUserInfo(null);
        if (result.fetchedCount === 0) {
          setDownloadInfo(INITIAL_DOWNLOAD_STATE);
          toast.error("登录状态已失效，请重新登录");
          setShowLoginModal(true);
          return;
        }
      }

      if (!result.cancelled && !result.errorMessage && result.totalCount === 0) {
        setDownloadInfo(INITIAL_DOWNLOAD_STATE);
        toast.success("云端暂无可取回的历史记录");
        return;
      }

      const finished = buildDownloadFinishedState(result);
      setDownloadInfo((prev) => ({
        ...prev,
        ...finished,
        isCancelling: false,
        totalCount: result.totalCount,
        fetchedCount: result.fetchedCount,
        mergedCount: result.mergedCount,
        skippedCount: result.skippedCount,
        currentPage: result.currentPage,
        totalPages: result.totalPages,
      }));
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
    }
  };

  const handleCancelDownload = () => {
    if (!downloadAbortRef.current) return;
    setDownloadInfo((prev) => ({ ...prev, isCancelling: true }));
    downloadAbortRef.current.abort();
  };

  const handleViewCloudData = () => {
    const baseUrl = import.meta.env.VITE_BASE_API || "https://bilibilihistory.mundane.ink";
    window.open(`${baseUrl}/dashboard`, "_blank");
  };

  const handleUpgrade = () => {
    const baseUrl = import.meta.env.VITE_BASE_API || "https://bilibilihistory.mundane.ink";
    window.open(`${baseUrl}/pricing`, "_blank");
  };

  const handleResetHistory = async () => {
    await markAllHistoryAsUnuploaded();
    toast.success("已将本地所有数据设置为未上传");
  };

  const uploadProgress =
    uploadInfo.totalCount > 0
      ? Math.round(
          ((uploadInfo.successCount + uploadInfo.failedCount) / uploadInfo.totalCount) * 100,
        )
      : 0;
  const uploadStatus: CloudTransferStatus = uploadInfo.isUploading
    ? "running"
    : uploadInfo.failedCount === 0 && uploadInfo.successCount > 0
      ? "success"
      : "error";

  const downloadProgress =
    downloadInfo.status === "success"
      ? 100
      : downloadInfo.totalCount > 0
        ? Math.min(100, Math.round((downloadInfo.fetchedCount / downloadInfo.totalCount) * 100))
        : downloadInfo.status === "running"
          ? null
          : 0;
  const downloadCopy = getDownloadStatusCopy(downloadInfo);

  return (
    <div className="mx-auto max-w-[880px] px-6 py-8 pb-16">
      <PageHeader
        title="云同步"
        description="把浏览器里的历史记录同步到云端，换设备也能接着找。免费用户最多上传 500 条，会员不限量。"
      />

      <UserInfo membership={membership} />

      <Card className="mt-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[14px] font-semibold text-ink dark:text-night-text">
              自动上传到云端
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted dark:text-night-muted">
              开启后每小时在后台自动上传新的历史记录，仅对有效期内的会员生效。
              {membership && !isMembershipValid(membership) && autoUploadEnabled && (
                <span className="text-brand-strong dark:text-brand">
                  当前不是会员，暂不会自动上传。
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoUploadEnabled}
            aria-label="自动上传历史记录到云端"
            onClick={() => handleAutoUploadToggle(!autoUploadEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-900 ${
              autoUploadEnabled ? "bg-brand" : "bg-ink-faint/40 dark:bg-night-line"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                autoUploadEnabled ? "translate-x-[22px]" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>
      </Card>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Card className="flex flex-col">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-strong dark:bg-brand/10 dark:text-brand">
            <UploadCloud className="h-4 w-4" />
          </div>
          <h3 className="text-[14px] font-semibold text-ink dark:text-night-text">上传到云端</h3>
          <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-ink-muted dark:text-night-muted">
            把本地尚未同步的记录分批上传，已经传过的不会重复上传。
          </p>
          <Button className="mt-4 w-full" onClick={handleUpload} disabled={isTransferring}>
            开始上传
          </Button>
        </Card>

        <Card className="flex flex-col">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-strong dark:bg-brand/10 dark:text-brand">
            <ExternalLink className="h-4 w-4" />
          </div>
          <h3 className="text-[14px] font-semibold text-ink dark:text-night-text">查看云端数据</h3>
          <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-ink-muted dark:text-night-muted">
            在网页端仪表盘浏览已经同步的记录，支持搜索与筛选。
          </p>
          <Button className="mt-4 w-full" onClick={handleViewCloudData}>
            打开仪表盘
          </Button>
        </Card>

        <Card className="flex flex-col">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-strong dark:bg-brand/10 dark:text-brand">
            <DownloadCloud className="h-4 w-4" />
          </div>
          <h3 className="text-[14px] font-semibold text-ink dark:text-night-text">从云端取回</h3>
          <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-ink-muted dark:text-night-muted">
            把云端历史记录分批拉回本地并智能合并，不会覆盖本地更新的记录。
          </p>
          <Button className="mt-4 w-full" onClick={handleDownload} disabled={isTransferring}>
            开始取回
          </Button>
        </Card>

        <Card className="flex flex-col">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-strong dark:bg-brand/10 dark:text-brand">
            <RotateCcw className="h-4 w-4" />
          </div>
          <h3 className="text-[14px] font-semibold text-ink dark:text-night-text">重置上传标记</h3>
          <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-ink-muted dark:text-night-muted">
            把所有本地记录改回未上传，下次上传会重新同步一遍。
          </p>
          <Button className="mt-4 w-full" onClick={handleResetHistory} disabled={isTransferring}>
            标记为未上传
          </Button>
        </Card>
      </div>

      <Card className="mt-6">
        <CardTitle hint="云端只保留每个视频最近一次观看；完整观看次数保存在本地、JSON 和 WebDAV v2 备份中。">
          使用说明
        </CardTitle>
        <ul className="space-y-2 text-[13px] text-ink-soft dark:text-night-muted">
          <li className="flex gap-2">
            <span className="mt-[7px] h-1 w-1 flex-shrink-0 rounded-full bg-ink-faint" />
            点击「开始上传」把本地数据同步到云端服务器。
          </li>
          <li className="flex gap-2">
            <span className="mt-[7px] h-1 w-1 flex-shrink-0 rounded-full bg-ink-faint" />
            点击「开始取回」把云端记录拉回本地并智能合并，已存在且更新的本地记录不会被覆盖。
          </li>
          <li className="flex gap-2">
            <span className="mt-[7px] h-1 w-1 flex-shrink-0 rounded-full bg-ink-faint" />
            点击「打开仪表盘」查看已经同步到云端的数据。
          </li>
          <li className="flex gap-2">
            <span className="mt-[7px] h-1 w-1 flex-shrink-0 rounded-full bg-ink-faint" />
            上传成功后记录会被标记为已上传，重复点击不会重复上传。
          </li>
          <li className="flex gap-2">
            <span className="mt-[7px] h-1 w-1 flex-shrink-0 rounded-full bg-ink-faint" />
            会员开启「自动上传到云端」后，插件每小时会在后台自动上传一次，无需手动操作。
          </li>
        </ul>
      </Card>

      {!isMember && <SubscribePromo variant="card" />}

      <CloudTransferModal
        isOpen={uploadInfo.isOpen}
        title="数据上传"
        status={uploadStatus}
        statusTitle={
          uploadInfo.isUploading
            ? "正在上传…"
            : `上传${uploadInfo.failedCount > 0 ? "完成" : "成功"}`
        }
        statusHint={uploadInfo.isUploading ? "请稍候，不要关闭此页面" : undefined}
        progressPercent={uploadProgress}
        stats={[
          { label: "总计", value: uploadInfo.totalCount },
          {
            label: "成功",
            value: uploadInfo.successCount,
            valueClassName: "text-emerald-600",
          },
          {
            label: "失败",
            value: uploadInfo.failedCount,
            valueClassName: "text-red-500",
          },
        ]}
        message={uploadInfo.message || undefined}
        extraAction={
          isQuotaMessage(uploadInfo.message) && !uploadInfo.isUploading ? (
            <Button className="w-full" onClick={handleUpgrade}>
              <Sparkles className="h-4 w-4" />
              升级会员，解锁不限量上传
            </Button>
          ) : undefined
        }
        onClose={() => setUploadInfo((prev) => ({ ...prev, isOpen: false }))}
      />

      <CloudTransferModal
        isOpen={downloadInfo.isOpen}
        title="从云端取回"
        status={downloadInfo.status}
        statusTitle={downloadCopy.title}
        statusHint={downloadCopy.hint}
        progressPercent={downloadProgress}
        progressLabel={
          downloadInfo.totalCount > 0
            ? `已处理 ${downloadInfo.fetchedCount.toLocaleString()} / ${downloadInfo.totalCount.toLocaleString()} 条`
            : "进度"
        }
        stats={[
          { label: "云端总数", value: downloadInfo.totalCount },
          {
            label: "已合并",
            value: downloadInfo.mergedCount,
            valueClassName: "text-emerald-600",
          },
          {
            label: "已跳过",
            value: downloadInfo.skippedCount,
            valueClassName: "text-ink-muted dark:text-night-muted",
          },
        ]}
        message={downloadInfo.message || undefined}
        messageTone={downloadInfo.status === "cancelled" ? "info" : "error"}
        onCancel={handleCancelDownload}
        isCancelling={downloadInfo.isCancelling}
        footerAction={
          downloadInfo.mergedCount > 0 ? (
            <Button
              size="sm"
              onClick={() => {
                setDownloadInfo((prev) => ({ ...prev, isOpen: false }));
                navigate("/");
              }}
            >
              查看历史记录
            </Button>
          ) : undefined
        }
        onClose={() => setDownloadInfo((prev) => ({ ...prev, isOpen: false }))}
      />

      <LoginModal isOpen={showLoginModal} onClose={() => setShowLoginModal(false)} />
    </div>
  );
};

export default CloudSync;
