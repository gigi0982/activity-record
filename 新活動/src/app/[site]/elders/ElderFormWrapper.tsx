'use client';

import { RotateCcw, Save } from 'lucide-react';
import { useActionState, useEffect, useRef } from 'react';
import { clearDraftGroup } from './assessment-draft';

type FormState = {
  errorMessage: string | null;
  responseId: number;
};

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
}: {
  children: React.ReactNode;
  action: (formData: FormData) => Promise<void>;
  draftStorageKeyPrefix?: string;
}) {
  const allowSubmitRef = useRef(false);
  const handledResponseIdRef = useRef(0);
  const hasUnsavedChangesRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const errorAlertRef = useRef<HTMLDivElement | null>(null);
  const [formState, formAction] = useActionState(
    async (prevState: FormState, formData: FormData): Promise<FormState> => {
      try {
        await action(formData);
        return {
          errorMessage: null,
          responseId: prevState.responseId + 1,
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
        return {
          errorMessage: e instanceof Error ? e.message : '儲存失敗，請重試。',
          responseId: prevState.responseId + 1,
        };
      }
    },
    { errorMessage: null, responseId: 0 }
  );

  useEffect(() => {
    if (formState.responseId === 0 || handledResponseIdRef.current === formState.responseId) return;
    handledResponseIdRef.current = formState.responseId;
    isSubmittingRef.current = false;

    if (!formState.errorMessage) {
      if (draftStorageKeyPrefix) {
        clearDraftGroup(draftStorageKeyPrefix);
      }
      hasUnsavedChangesRef.current = false;
      return;
    }

    hasUnsavedChangesRef.current = true;
    window.requestAnimationFrame(() => {
      errorAlertRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }, [draftStorageKeyPrefix, formState.errorMessage, formState.responseId]);

  useEffect(() => {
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

      const shouldLeave = window.confirm('評估資料尚未按「儲存評估紀錄」，確定要離開這個畫面嗎？草稿會保存在這台裝置。');
      if (!shouldLeave) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      discardUnsavedState();
      window.location.assign(nextUrl.href);
    };
    const handlePopState = () => {
      if (!hasUnsavedChangesRef.current || isSubmittingRef.current) return;

      const shouldLeave = window.confirm('評估資料尚未按「儲存評估紀錄」，確定要離開這個畫面嗎？草稿會保存在這台裝置。');
      if (shouldLeave) {
        discardUnsavedState();
        return;
      }

      window.history.forward();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleDocumentClick, true);
    window.addEventListener('popstate', handlePopState);
    return () => {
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
          <div className="mt-1 text-xs text-red-600">請修正上方提示後再按一次儲存；若要先離開，草稿仍會保存在這台裝置。</div>
        </div>
      ) : null}
      {children}
    </form>
  );
}
