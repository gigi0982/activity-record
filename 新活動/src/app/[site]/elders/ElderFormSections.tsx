'use client';

import { createContext, useContext, useMemo, useState } from 'react';

type ElderFormNavItem = {
  id: string;
  label: string;
};

type ElderFormTabsContextValue = {
  activeId: string;
};

const ElderFormTabsContext = createContext<ElderFormTabsContextValue | null>(null);

export const ELDER_FORM_NAV_ITEMS: ElderFormNavItem[] = [
  { id: 'basic-info', label: '個案主檔' },
  { id: 'family-contact', label: '家屬 / LINE 綁定' },
  { id: 'fee-settings', label: '服務與收費' },
  { id: 'functional-assessment', label: '工作史 / 興趣' },
  { id: 'satisfaction-surveys', label: '回饋與負荷追蹤' },
];

function getNavDescription(itemId: string) {
  return (
    {
      'basic-info': '姓名、收結案、出生與基本資格',
      'family-contact': '家屬電話、關係與 LINE 綁定',
      'signed-documents': '服務申請表、附件同意與簽名',
      'fee-settings': 'BD03 額度、元大資料與個別收費設定',
      'service-setup': '工作史、個案特性與興趣偏好',
      'functional-assessment': '工作史、個案特性與興趣偏好',
      'assessment-history': 'CDR、ADL、IADL 與評估歷程',
      'satisfaction-surveys': '滿意度、訪視與照顧負荷追蹤',
    }[itemId] || '切換查看不同資料區塊'
  );
}

export function ElderFormTabs({
  children,
  items = ELDER_FORM_NAV_ITEMS,
}: {
  children: React.ReactNode;
  items?: ElderFormNavItem[];
}) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? '');
  const contextValue = useMemo(() => ({ activeId }), [activeId]);

  return (
    <ElderFormTabsContext.Provider value={contextValue}>
      <nav className="sticky top-4 z-20 mb-5 rounded-3xl border border-emerald-200 bg-white/95 p-4 shadow-sm backdrop-blur">
        <div className="mb-3 text-base font-semibold text-emerald-800">導覽選單</div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((item) => {
            const isActive = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveId(item.id)}
                className={`min-h-16 rounded-2xl border px-4 py-4 text-left transition ${
                  isActive
                    ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <div className="text-base font-semibold">{item.label}</div>
                <div className={`mt-1 text-sm ${isActive ? 'text-emerald-50' : 'text-emerald-700'}`}>
                  {getNavDescription(item.id)}
                </div>
              </button>
            );
          })}
        </div>
      </nav>
      {children}
    </ElderFormTabsContext.Provider>
  );
}

export function ElderFormSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const context = useContext(ElderFormTabsContext);
  if (!context) throw new Error('ElderFormSection must be used within ElderFormTabs');

  const isActive = context.activeId === id;

  return (
    <section
      id={id}
      hidden={!isActive}
      aria-hidden={!isActive}
      className={isActive ? 'rounded-2xl border border-gray-200 bg-gray-50/70 p-4 md:p-5' : 'hidden'}
    >
      <div className="mb-4">
        <h2 className="text-xl font-semibold text-gray-900">{title}</h2>
        {description ? <p className="mt-1 text-base text-gray-600">{description}</p> : null}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
