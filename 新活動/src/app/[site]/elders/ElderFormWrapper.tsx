'use client';

import { RotateCcw, Save } from 'lucide-react';
import { Fragment, useActionState, useEffect, useRef } from 'react';
import { clearDraftGroup, clearDraftKeys } from './assessment-draft';
import { ASSESSMENT_DRAFT_SUFFIXES, type AssessmentSectionName } from './assessment-sections';

type FormState = {
  errorMessage: string | null;
  responseId: number;
  /** 這次送出的是哪個儲存區塊（表單裡的 section 欄位）。 */
  section: string;
  /** 成功儲存的次數。 */
  savedCount: number;
};

/** 使用者已確認離開；同一頁的其他表單（關懷訪視清單）一併放行，不再各問一次。 */
const DISCARD_EVENT = 'elder-form:discard';

function isSubmitControl(target: EventTarget | null): target is HTMLButtonElement | HTMLInputElement {
  return (
    (target instanceof HTMLButtonElement && target.type === 'submit') ||
    (target instanceof HTMLInputElement && target.type === 'submit')
  );
}

export function ElderFormWrapper({
  children,
  action,
  draftStorageKeyPrefix,
  onSaved,
  resetOnSave,
}: {
  children: React.ReactNode;
  /** 預期內的失敗（例如資料已被別人更新）用回傳 errorMessage 的方式，不要用丟錯，正式環境丟錯的訊息會被遮蔽。 */
  action: (formData: FormData) => Promise<void | { errorMessage?: string }>;
  draftStorageKeyPrefix?: string;
  /** 儲存成功後呼叫；上層可據此重新載入表單，讓畫面改用剛存下的最新資料。 */
  onSaved?: () => void;
  /** 成功儲存後重建欄位，讓紀錄列帶著剛存下的內容；沒有 onSaved 可用的伺服器頁面用這個。 */
  resetOnSave?: boolean;
}) {
  const allowSubmitRef = useRef(false);
  const handledResponseIdRef = useRef(0);
  const hasUnsavedChangesRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const saveFailedRef = useRef(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const errorAlertRef = useRef<HTMLDivElement | null>(null);
  const [formState, formAction] = useActionState(
    async (prevState: FormState, formData: FormData): Promise<FormState> => {
      const section = String(formData.get('section') || 'all');
      try {
        const result = await action(formData);
        saveFailedRef.current = Boolean(result && result.errorMessage);
        if (result && result.errorMessage) {
          return { ...prevState, errorMessage: result.errorMessage, responseId: prevState.responseId + 1, section };
        }
        return {
          errorMessage: null,
          responseId: prevState.responseId + 1,
          section,
          savedCount: prevState.savedCount + 1,
        };
      } catch (e) {
        // Re-throw Next.js internal errors (redirect, not-found, etc.)
        if (
          e &&
          typeof e === 'object' &&
          'digest' in e &&
          typeof (e as { digest?: string }).digest === 'string' &&
          ((e as { digest: string }).digest.startsWith('NEXT_REDIRECT') ||
            (e as { digest: string }).digest.startsWith('NEXT_NOT_FOUND'))
        ) {
          throw e;
        }
        // 走到這裡的是網路中斷或系統錯誤，訊息是英文或在正式環境被遮蔽，不拿來顯示。
        saveFailedRef.current = true;
        return {
          ...prevState,
          errorMessage: '儲存失敗，請確認網路連線或重新登入後再試。若是新增資料，重送前請先確認是否已經建立。',
          responseId: prevState.responseId + 1,
          section,
        };
      }
    },
    { errorMessage: null, responseId: 0, section: 'all', savedCount: 0 }
  );

  useEffect(() => {
    if (formState.responseId === 0 || handledResponseIdRef.current === formState.responseId) return;
    handledResponseIdRef.current = formState.responseId;
    isSubmittingRef.current = false;

    if (!formState.errorMessage) {
      if (draftStorageKeyPrefix) {
        // 只清掉剛儲存區塊的草稿（'all' 是全部）；其他區塊的草稿和還沒處理的舊草稿提示要留著。
        const suffixes = ASSESSMENT_DRAFT_SUFFIXES[formState.section as AssessmentSectionName];
        clearDraftKeys(draftStorageKeyPrefix, suffixes ?? Object.values(ASSESSMENT_DRAFT_SUFFIXES).flat());
      }
      hasUnsavedChangesRef.current = false;
      onSaved?.();
      return;
    }

    hasUnsavedChangesRef.current = true;
    window.requestAnimationFrame(() => {
      errorAlertRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }, [draftStorageKeyPrefix, formState.errorMessage, formState.responseId, formState.section, onSaved]);

  useEffect(() => {
    const leaveMessage = draftStorageKeyPrefix
      ? '評估資料尚未按「儲存評估紀錄」，確定要離開這個畫面嗎？草稿會保存在這台裝置。'
      : '剛填的內容尚未儲存，離開後不會保留。確定要離開這個畫面嗎？';
    // React 在 form action 結束後會重設表單；儲存失敗時擋下來，剛填的內容才不會消失。
    // 重設發生在 React commit 期間，onReset 收不到，所以用原生事件。
    const form = formRef.current;
    const keepInputAfterFailure = (event: Event) => {
      if (saveFailedRef.current) event.preventDefault();
    };
    const discardUnsavedState = () => {
      hasUnsavedChangesRef.current = false;
      isSubmittingRef.current = false;
    };
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChangesRef.current || isSubmittingRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const handleDocumentClick = (event: MouseEvent) => {
      if (!hasUnsavedChangesRef.current || isSubmittingRef.current) return;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;

      const nextUrl = new URL(anchor.href, window.location.href);
      const currentUrl = new URL(window.location.href);
      if (nextUrl.href === currentUrl.href) return;

      const shouldLeave = window.confirm(leaveMessage);
      if (!shouldLeave) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      window.dispatchEvent(new Event(DISCARD_EVENT));
      window.location.assign(nextUrl.href);
    };
    const handlePopState = () => {
      if (!hasUnsavedChangesRef.current || isSubmittingRef.current) return;

      const shouldLeave = window.confirm(leaveMessage);
      if (shouldLeave) {
        window.dispatchEvent(new Event(DISCARD_EVENT));
        return;
      }

      window.history.forward();
    };

    form?.addEventListener('reset', keepInputAfterFailure);
    window.addEventListener(DISCARD_EVENT, discardUnsavedState);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleDocumentClick, true);
    window.addEventListener('popstate', handlePopState);
    return () => {
      form?.removeEventListener('reset', keepInputAfterFailure);
      window.removeEventListener(DISCARD_EVENT, discardUnsavedState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleDocumentClick, true);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [draftStorageKeyPrefix]);

  function markExplicitSubmit(target: EventTarget | null) {
    allowSubmitRef.current = isSubmitControl(target);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    if (isSubmitControl(e.target) && (e.key === 'Enter' || e.key === ' ')) {
      allowSubmitRef.current = true;
      return;
    }

    if (
      e.key === 'Enter' &&
      e.target instanceof HTMLElement &&
      e.target.tagName !== 'TEXTAREA' &&
      !isSubmitControl(e.target)
    ) {
      e.preventDefault();
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    const submitter = (e.nativeEvent as SubmitEvent).submitter ?? null;
    const isExplicitSubmit = allowSubmitRef.current || isSubmitControl(submitter);
    allowSubmitRef.current = false;

    if (!isExplicitSubmit) {
      e.preventDefault();
      return;
    }

    isSubmittingRef.current = true;
    hasUnsavedChangesRef.current = false;
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      onKeyDown={handleKeyDown}
      onPointerDownCapture={(e) => markExplicitSubmit(e.target)}
      onMouseDownCapture={(e) => markExplicitSubmit(e.target)}
      onTouchStartCapture={(e) => markExplicitSubmit(e.target)}
      onClickCapture={(e) => markExplicitSubmit(e.target)}
      onChangeCapture={() => {
        hasUnsavedChangesRef.current = true;
      }}
      onSubmit={handleSubmit}
      className="space-y-4"
    >
      {draftStorageKeyPrefix ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-center gap-2">
            <Save className="h-4 w-4" />
            編輯中的內容會自動保存在這台裝置；如果頁面跳回去，重新打開此長者的評估區即可接續。
          </div>
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('要清除這位長者目前裝置上的評估草稿，並重新載入最新資料嗎？')) return;
              clearDraftGroup(draftStorageKeyPrefix);
              window.location.reload();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            清除本機草稿
          </button>
        </div>
      ) : null}
      {formState.errorMessage ? (
        <div
          ref={errorAlertRef}
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          ⚠️ {formState.errorMessage}
          <div className="mt-1 text-xs text-red-600">
            {draftStorageKeyPrefix
              ? '請依上方提示處理後再按一次儲存；若要先離開，草稿仍會保存在這台裝置。'
              : '剛填的內容仍在畫面上，依上方提示處理後再按一次儲存；離開此頁就不會保留。'}
          </div>
        </div>
      ) : null}
      <Fragment key={resetOnSave ? formState.savedCount : 0}>{children}</Fragment>
    </form>
  );
}
