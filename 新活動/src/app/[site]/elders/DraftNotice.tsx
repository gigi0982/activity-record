export type DraftNoticeProps = {
  /** 沒有套用的舊草稿內容。 */
  outdated: string[];
  /** 編輯到一半時，這一區的資料在別處被更新。 */
  changedElsewhere: boolean;
  onDiscard: () => void;
};

export function DraftNotice({ outdated, changedElsewhere, onDiscard }: DraftNoticeProps) {
  if (!changedElsewhere && outdated.length === 0) return null;

  return (
    <div role="status" className="my-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {changedElsewhere ? (
        <p className="font-semibold">這一區的資料剛在別處更新，畫面上是你依舊資料做的編輯。請重新整理頁面，核對最新資料後再儲存。</p>
      ) : null}
      {outdated.length > 0 ? (
        <>
          <p className="font-semibold">這台裝置有一份沒有套用的舊草稿，目前顯示最新資料。</p>
          <p className="mt-1 text-xs">舊草稿裡和目前資料不同的內容（仍需要的話，請核對後重新填寫）：</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {outdated.map((line) => (
              <li key={line} className="whitespace-pre-wrap break-words">
                {line}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onDiscard}
            className="mt-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            捨棄舊草稿
          </button>
        </>
      ) : null}
    </div>
  );
}
