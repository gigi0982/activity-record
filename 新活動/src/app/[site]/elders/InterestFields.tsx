import {
  DYNAMIC_INTEREST_OPTIONS,
  STATIC_INTEREST_OPTIONS,
  getCustomInterestText,
} from '@/lib/elder-interests';

export function InterestFields({
  staticInterests = [],
  dynamicInterests = [],
}: {
  staticInterests?: string[];
  dynamicInterests?: string[];
}) {
  return (
    <fieldset className="space-y-4 rounded-lg border border-emerald-200 bg-emerald-50/40 p-4">
      <legend className="px-2 text-sm font-medium text-emerald-800">興趣紀錄</legend>
      <p className="text-xs text-emerald-700">
        可勾選常見興趣；若沒有適合選項，請在「其他」自行填寫，多個興趣可用頓號、逗號或換行分隔。
      </p>
      <InterestGroup
        title="靜態興趣"
        name="staticInterests"
        otherName="staticInterestsOther"
        options={STATIC_INTEREST_OPTIONS}
        selected={staticInterests}
        hint="偏向坐著或安靜進行的活動，可協助安排桌邊、懷舊、陪伴型活動。"
      />
      <InterestGroup
        title="動態興趣"
        name="dynamicInterests"
        otherName="dynamicInterestsOther"
        options={DYNAMIC_INTEREST_OPTIONS}
        selected={dynamicInterests}
        hint="偏向移動、伸展或操作型活動，可協助安排運動、外出、團體互動。"
      />
    </fieldset>
  );
}

function InterestGroup({
  title,
  name,
  otherName,
  options,
  selected,
  hint,
}: {
  title: string;
  name: string;
  otherName: string;
  options: readonly string[];
  selected: string[];
  hint: string;
}) {
  const selectedSet = new Set(selected);
  return (
    <section className="rounded-xl bg-white p-3 shadow-sm">
      <div className="mb-2">
        <h2 className="text-sm font-semibold text-gray-800">{title}</h2>
        <p className="mt-1 text-xs text-gray-500">{hint}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {options.map((option) => (
          <label
            key={option}
            className="flex min-h-10 items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            <input
              type="checkbox"
              name={name}
              value={option}
              defaultChecked={selectedSet.has(option)}
              className="h-4 w-4 text-emerald-600"
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-medium text-gray-700">其他{title}</span>
        <textarea
          name={otherName}
          defaultValue={getCustomInterestText(selected, options)}
          rows={2}
          placeholder={`例如：${title === '靜態興趣' ? '拼圖、書法、聽廣播' : '太極、散步到公園、簡易家務'}`}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30"
        />
      </label>
    </section>
  );
}
