import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, it } from 'node:test';
import { getAllSites, getSiteShortName } from '../config/sites';
import { ATTACHMENT_PDF2_PAGE_IMAGES, ATTACHMENT_PDF2_PDF_URL } from './attachment-pdf2';
import {
  SERVICE_APPLICATION_PAGE_IMAGES,
  SERVICE_APPLICATION_PDF_URL,
  SERVICE_APPLICATION_TEMPLATE_SITE_ID,
} from './service-application';

describe('signed form assets', () => {
  const files = [
    ...SERVICE_APPLICATION_PAGE_IMAGES,
    ...ATTACHMENT_PDF2_PAGE_IMAGES,
    SERVICE_APPLICATION_PDF_URL,
    ATTACHMENT_PDF2_PDF_URL,
  ].map((url) => `public${url}`);

  it('exist and are not excluded from git', () => {
    for (const file of files) assert.ok(existsSync(file), file);
    // 回傳碼 1＝沒有任何檔案被忽略；沒有 git 的環境（status 128 或 null）略過。
    const ignored = spawnSync('git', ['check-ignore', '--no-index', ...files], { encoding: 'utf8' });
    if (ignored.status === 0) assert.fail(`被 .gitignore 排除：${ignored.stdout}`);
  });
});

describe('service application site name', () => {
  // 底圖保留「樂智據點」、系統只填前面的簡稱，新增據點若不是這個命名就要改版型。
  it('every site name is its short name plus 樂智據點', () => {
    for (const site of getAllSites()) assert.equal(`${getSiteShortName(site.id)}樂智據點`, site.name);
  });

  it('raw template PDF belongs to 羅東', () => {
    assert.equal(getSiteShortName(SERVICE_APPLICATION_TEMPLATE_SITE_ID), '羅東');
  });
});
