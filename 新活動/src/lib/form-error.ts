/**
 * 正式環境會遮蔽 server action 丟出的訊息，表單要看得到的錯誤得改用回傳值。
 * 只回傳本系統自己寫的中文檢查訊息（一般 Error）；redirect、資料庫等其他錯誤照常丟出，內部細節不外洩。
 */
export async function returnFormError<T>(run: () => Promise<T>): Promise<T | { errorMessage: string }> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.constructor === Error && /[一-鿿]/.test(error.message)) {
      return { errorMessage: error.message };
    }
    throw error;
  }
}
