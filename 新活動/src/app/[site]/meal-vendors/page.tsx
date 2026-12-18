import { Store, Plus, RotateCcw, Ban } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import { MEAL_VENDOR_KINDS, MEAL_VENDOR_KIND_LABELS, type MealVendorKind } from '@/lib/meal-vendors';
import { getQuickMealSourceLabels } from '@/lib/quick-registration';
import { createMealVendor, setMealVendorActive } from './actions';
import { requirePageUser } from '@/lib/session';

export default async function MealVendorsPage({ params }: { params: Promise<{ site: string }> }) {
  await requirePageUser();
  const { site: siteId } = await params;
  const vendors = await prisma.mealVendor.findMany({
    where: { siteId },
    orderBy: [{ name: 'asc' }],
  });
  // 尚未建立名單時，快速登記會沿用據點原本設定的廠商，這裡一併說明避免誤以為資料遺失。
  const legacyLabels = getQuickMealSourceLabels(siteId);
  const legacyVendorNames = [legacyLabels.vendorA, legacyLabels.vendorB].filter(Boolean);

  async function addAction(formData: FormData) {
    'use server';
    await createMealVendor(siteId, formData);
  }

  async function toggleActiveAction(vendorId: string, nextActive: boolean) {
    'use server';
    const formData = new FormData();
    formData.set('id', vendorId);
    formData.set('isActive', String(nextActive));
    await setMealVendorActive(siteId, formData);
  }

  return (
    <div className="mx-auto max-w-2xl p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="mb-1 flex items-center gap-2 text-xl font-bold text-gray-800">
        <Store className="h-5 w-5 text-amber-600" />
        廠商管理
      </h1>
      <p className="mb-4 text-sm text-gray-500">
        設定長餐（長者餐點）與外餐（外傭餐點）廠商名單，會同步到「快速登記」的長餐廠商／外餐廠商下拉選單。
      </p>

      {MEAL_VENDOR_KINDS.map((kind) => (
        <MealVendorKindSection
          key={kind}
          kind={kind}
          vendors={vendors.filter((vendor) => vendor.kind === kind)}
          legacyVendorNames={legacyVendorNames}
          addAction={addAction}
          toggleActiveAction={toggleActiveAction}
        />
      ))}
    </div>
  );
}

function MealVendorKindSection({
  kind,
  vendors,
  legacyVendorNames,
  addAction,
  toggleActiveAction,
}: {
  kind: MealVendorKind;
  legacyVendorNames: string[];
  vendors: { id: string; name: string; isActive: boolean }[];
  addAction: (formData: FormData) => Promise<void>;
  toggleActiveAction: (vendorId: string, nextActive: boolean) => Promise<void>;
}) {
  const activeVendors = vendors.filter((vendor) => vendor.isActive);
  const inactiveVendors = vendors.filter((vendor) => !vendor.isActive);

  return (
    <section className="mb-5 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-base font-semibold text-gray-800">{MEAL_VENDOR_KIND_LABELS[kind]}</h2>

      <form action={addAction} className="mb-3 flex gap-2">
        <input type="hidden" name="kind" value={kind} />
        <input
          name="name"
          placeholder="廠商名稱，例如：慈心便當"
          required
          maxLength={40}
          className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-700"
        >
          <Plus className="h-4 w-4" />
          新增
        </button>
      </form>

      {activeVendors.length === 0 ? (
        <div className="rounded-lg border border-dashed border-amber-200 bg-amber-50/60 px-3 py-4 text-center text-sm">
          <p className="font-medium text-amber-800">尚未設定{MEAL_VENDOR_KIND_LABELS[kind]}</p>
          <p className="mt-1 text-xs text-amber-700">
            快速登記目前仍沿用原本的「{legacyVendorNames.join('、')}」，不影響現場登記；
            在這裡建立正式名單後就會改用新名單。
          </p>
        </div>
      ) : (
        <div className="divide-y rounded-lg border border-gray-100">
          {activeVendors.map((vendor) => (
            <div key={vendor.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-sm font-medium text-gray-800">{vendor.name}</span>
              <form
                action={async () => {
                  'use server';
                  await toggleActiveAction(vendor.id, false);
                }}
              >
                <button
                  type="submit"
                  aria-label={`停用廠商：${vendor.name}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-100 px-2 py-1 text-xs text-red-500 hover:bg-red-50"
                >
                  <Ban className="h-3.5 w-3.5" />
                  停用
                </button>
              </form>
            </div>
          ))}
        </div>
      )}

      {inactiveVendors.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-gray-400 hover:text-gray-600">
            已停用（{inactiveVendors.length}）
          </summary>
          <div className="mt-2 divide-y rounded-lg border border-gray-100">
            {inactiveVendors.map((vendor) => (
              <div key={vendor.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="text-sm text-gray-400 line-through">{vendor.name}</span>
                <form
                  action={async () => {
                    'use server';
                    await toggleActiveAction(vendor.id, true);
                  }}
                >
                  <button
                    type="submit"
                    aria-label={`恢復廠商：${vendor.name}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-100 px-2 py-1 text-xs text-emerald-600 hover:bg-emerald-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    恢復
                  </button>
                </form>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
