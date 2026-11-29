import { test } from "node:test";
import assert from "node:assert/strict";
import { _electron } from "playwright";
import { createRequire } from "node:module";
const executablePath = createRequire(import.meta.url)("electron");
import { mkdtemp, rm, readdir, readFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
const traces = new WeakMap();
async function trackedPage(app, options) {
    const page = await app.firstWindow(options);
    const out = process.env.NOVEL_RUNTIME_E2E_ARTIFACTS;
    if (out && !traces.has(app)) {
        await mkdir(out, { recursive: true });
        await page.context().tracing.start({
            screenshots: true,
            snapshots: true,
            sources: false,
        });
        traces.set(app, { page, out, id: randomUUID() });
    }
    return page;
}
async function shot(page, name) {
    const out = process.env.NOVEL_RUNTIME_E2E_ARTIFACTS;
    if (!out) return;
    await mkdir(join(out,"screens"),{recursive:true});
    await page.screenshot({path:join(out,"screens",name+".png"),timeout:10000,animations:"disabled"});
}
async function visualSize(app) {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1600,900));
}
async function closeTracked(app) {
    const item = traces.get(app);
    if (item) {
        traces.delete(app);
        try {
            await item.page.screenshot({
                path: join(item.out, item.id + ".png"),
                timeout: 3000,
            });
        } catch {}
        try {
            await item.page
                .context()
                .tracing.stop({ path: join(item.out, item.id + ".zip") });
        } catch (e) {
            console.error("trace capture:", String(e));
        }
    }
    await app.close();
}
async function acceptPrompt(page, title = "确认操作", action = "确认") {
    await page
        .getByRole("dialog", { name: title, exact: true })
        .getByRole("button", { name: action, exact: true })
        .click();
}
test(
    "desktop demo: generate, approve, restart and reopen canon",
    { timeout: 120000 },
    async () => {
        const dir = await mkdtemp(join(tmpdir(), "novel-e2e-"));
        let app;
        try {
            const launch = () =>
                _electron.launch({
                    executablePath,
                    args: [".", "--demo"],
                    env: { ...process.env, NOVEL_RUNTIME_TEST_DIR: dir },
                    timeout: 30000,
                });
            app = await launch();
            app.on("console", (m) => console.log("electron:", m.text()));
            let page = await trackedPage(app, { timeout: 45000 });
            page.on("pageerror", (e) => console.error("renderer:", e.message));
            await page.getByText("Demo · 无网络", { exact: true }).waitFor();
            await visualSize(app);
            await shot(page,"01-write-copilot");
            await page.keyboard.press("Control+k");
            await page.getByRole("dialog",{name:"全局命令面板"}).waitFor();
            await shot(page,"15-command-palette");
            await page.keyboard.press("Escape");
            await page.locator(".binderActions .primary").click();
            await page.getByRole("menu",{name:"新建"}).waitFor();
            await shot(page,"24-quick-create");
            await page.keyboard.press("Escape");
            await page
                .getByRole("region", { name: "AI 助手", exact: true })
                .getByRole("log", { name: "写作对话" })
                .waitFor();
            if (process.platform === "win32") {
                assert.equal(
                    await app.evaluate(({ BrowserWindow }) =>
                        BrowserWindow.getAllWindows()[0].isMenuBarVisible(),
                    ),
                    false,
                );
                const titleBar = await page.evaluate(() => {
                    const overlay = navigator.windowControlsOverlay;
                    const area = overlay?.getTitlebarAreaRect();
                    const actionRight = document
                        .querySelector(".appActions")
                        .getBoundingClientRect().right;
                    return {
                        visible: overlay?.visible,
                        safe: !!area && actionRight <= area.x + area.width + 1,
                    };
                });
                assert.deepEqual(titleBar, { visible: true, safe: true });
            }
            await page
                .getByRole("button", { name: "专注模式", exact: true })
                .click();
            await page
                .getByRole("complementary", { name: "写作侧栏" })
                .waitFor({ state: "hidden" });
            await shot(page,"05-focus");
            await page
                .getByRole("button", { name: "退出专注", exact: true })
                .click();
            await page
                .getByRole("button", { name: "生成", exact: true })
                .click();
            await page
                .getByPlaceholder("本章目标及明确约束")
                .fill("写回家的场景");
            await page.getByRole("button", { name: "规划并创作" }).click();
            await page.getByRole("button", { name: "保存章节" }).waitFor();
            await page
                .getByRole("button", { name: /^审阅/, pressed: true })
                .waitFor();
            await page
                .getByRole("textbox", { name: "章节正文", exact: true })
                .waitFor();
            await page.waitForFunction(() =>
                document
                    .querySelector(".inlineProse")
                    ?.textContent?.includes("她推开门"),
            );
            await page
                .getByRole("button", { name: "设置", exact: true })
                .click();
            await page.getByRole("main", { name: "设置" }).waitFor();
            for(const [n,label] of ["模型与账户","写作 Skill 与语言基线","项目与篇幅参数","书架、导出与备份","Lab Runner 本地验收","外观、快捷键与更新"].entries()){
              await page.locator(".settingsNavigation").getByRole("button",{name:new RegExp("^"+label)}).click();
              await shot(page,"14-"+(n+1)+"-settings");
            }
            if (process.platform === "win32") {
                const disabled = await app.evaluate(({ BrowserWindow }) => {
                    const window = BrowserWindow.getAllWindows()[0];
                    return [
                        window.isMinimizable(),
                        window.isMaximizable(),
                        window.isClosable(),
                    ];
                });
                assert.deepEqual(disabled, [true, true, true]);
            }
            await page
                .getByRole("main", { name: "设置" })
                .getByRole("button", { name: "关闭", exact: true })
                .click();
            await page
                .getByRole("button", { name: "保存章节", exact: true })
                .click();
            await shot(page,"18-canon-confirmation");
            await acceptPrompt(page, "审核并保存为正式章节", "确认入库");
            await page
                .getByRole("button", { name: "第1章", exact: true })
                .waitFor();
            await page.locator(".canonRow").first().click({button:"right"});
            await page.getByRole("menu").waitFor();
            await shot(page,"16-chapter-context-menu");
            await page.getByRole("menuitem",{name:"在分屏中对照打开",exact:true}).click();
            await page.locator(".pinnedReference").waitFor();
            await shot(page,"02-split-reference");
            await page.getByRole("button",{name:"取消钉选",exact:true}).click();
            await closeTracked(app);
            app = await launch();
            page = await trackedPage(app);
            await page
                .getByRole("button", { name: "第1章", exact: true })
                .click();
            await page
                .getByText("她推开门，屋里的灯还亮着。", { exact: true })
                .waitFor();
            assert.ok(true);
        } finally {
            if (app) await closeTracked(app).catch(() => {});
            await rm(dir, { recursive: true, force: true });
        }
    },
);

test(
    "desktop isolates books and restores autosaved working copies",
    { timeout: 120000 },
    async () => {
        const dir = await mkdtemp(join(tmpdir(), "novel-project-e2e-"));
        let app;
        try {
            const launch = () =>
                _electron.launch({
                    executablePath,
                    args: [".", "--demo"],
                    env: { ...process.env, NOVEL_RUNTIME_TEST_DIR: dir },
                    timeout: 30000,
                });
            app = await launch();
            let page = await trackedPage(app);
            await page.getByText("Demo · 无网络", { exact: true }).waitFor();
            await page
                .getByRole("textbox", { name: "章节正文", exact: true })
                .fill("原始小说的未提交稿件。");
            await page.getByText("已自动保存", { exact: true }).waitFor();
            await page
                .getByRole("button", { name: "管理小说与分支", exact: true })
                .click();
            let projects = page.getByRole("dialog", { name: "小说与分支" });
            await projects.getByPlaceholder("新小说书名").fill("另一本小说");
            await projects
                .getByRole("button", { name: "创建小说", exact: true })
                .click();
            await projects
                .getByRole("button", { name: "关闭", exact: true })
                .click();
            await page.waitForFunction(
                () =>
                    document.querySelector(".inlineProse")?.textContent === "",
            );
            await page
                .getByRole("textbox", { name: "章节正文", exact: true })
                .fill("另一本小说的稿件。");
            await page.getByText("已自动保存", { exact: true }).waitFor();
            await page
                .getByRole("button", { name: "管理小说与分支", exact: true })
                .click();
            await projects
                .getByLabel("当前小说", { exact: true })
                .selectOption("legacy");
            await projects
                .getByRole("button", { name: "关闭", exact: true })
                .click();
            await page.waitForFunction(
                () =>
                    document.querySelector(".inlineProse")?.textContent ===
                    "原始小说的未提交稿件。",
            );
            await closeTracked(app);
            app = await launch();
            page = await trackedPage(app);
            await page.waitForFunction(
                () =>
                    document.querySelector(".inlineProse")?.textContent ===
                    "原始小说的未提交稿件。",
            );
            await page
                .getByRole("button", { name: "管理小说与分支", exact: true })
                .click();
            projects = page.getByRole("dialog", { name: "小说与分支" });
            await projects
                .getByLabel("当前小说", { exact: true })
                .selectOption({ label: "另一本小说" });
            await projects
                .getByRole("button", { name: "关闭", exact: true })
                .click();
            await page.waitForFunction(
                () =>
                    document.querySelector(".inlineProse")?.textContent ===
                    "另一本小说的稿件。",
            );
        } finally {
            if (app) await closeTracked(app).catch(() => {});
            await rm(dir, { recursive: true, force: true });
        }
    },
);

test(
    "0.5 workbench: rich draft, visual events, Copilot, outline and grounded historical editing",
    { timeout: 180000 },
    async () => {
        const dir = await mkdtemp(join(tmpdir(), "novel-studio-e2e-"));
        let app;
        try {
            const launch = () =>
                _electron.launch({
                    executablePath,
                    args: [".", "--demo"],
                    env: { ...process.env, NOVEL_RUNTIME_TEST_DIR: dir },
                    timeout: 30000,
                });
            app = await launch();
            let page = await trackedPage(app);
            page.on("pageerror", (e) => console.error("renderer:", e.message));
            page.setDefaultTimeout(20000);
            await page.getByText("Demo · 无网络", { exact: true }).waitFor();
            await page
                .getByRole("textbox", { name: "章节正文", exact: true })
                .fill("她推开门。");
            await page
                .getByRole("toolbar", { name: "正文格式与视图" })
                .getByRole("button", { name: "粗体", exact: true })
                .waitFor();
            await page
                .getByRole("textbox", { name: "章节正文", exact: true })
                .fill("她推开门。灯还亮着。");
            assert.equal(await page.getByRole("dialog").count(), 0);
            await page.getByRole("button", { name: /^审阅/ }).click();
            await page
                .getByRole("button", { name: "添加状态记录", exact: true })
                .click();
            await page.getByRole("button", { name: "编辑状态变更" }).click();
            await page.getByRole("button", { name: "新增状态提议" }).click();
            const event = page.locator(".eventForm");
            await event.getByLabel("实体", { exact: true }).fill("她");
            await event.getByLabel("字段", { exact: true }).fill("位置");
            await event.getByLabel("新状态", { exact: true }).fill("家");
            await event.getByLabel("原文证据", { exact: true }).fill("推开门");
            await event.getByRole("button", { name: "校验并保存" }).click();
            await shot(page,"22-inspector-review");
            await page.getByRole("button", { name: "保存章节" }).click();
            await acceptPrompt(page, "审核并保存为正式章节", "确认入库");
            await page
                .getByRole("button", { name: "第1章", exact: true })
                .waitFor();
            await page
                .getByRole("button", { name: "知识库", exact: true })
                .click();
            const knowledge = page.getByRole("main", { name: "知识库" });
            assert.equal(await page.getByRole("dialog").count(), 0);
            await visualSize(app);
            await knowledge
                .getByPlaceholder("粘贴设定、人物、伏笔等")
                .fill("这座房子有一盏灯。");
            await knowledge
                .getByRole("button", { name: "保存知识", exact: true })
                .click();
            await knowledge
                .getByRole("button", {
                    name: "世界观 · canonical",
                    exact: true,
                })
                .waitFor();
            await shot(page,"08-world-document");
            await page
                .getByRole("button", { name: "稿件", exact: true })
                .click();
            await page
                .getByRole("button", { name: "AI 助手", exact: true })
                .click();
            const assistant = page.getByRole("region", { name: "AI 助手" });
            await page
                .getByRole("textbox", {
                    name: "章节正文",
                    exact: true,
                })
                .waitFor({ state: "visible" });
            await assistant.getByLabel("对话模型").waitFor();
            await assistant.getByLabel("作者协作消息").fill("讨论小说");
            await assistant
                .getByRole("button", { name: "发送", exact: true })
                .click();
            await assistant
                .getByText("这是离线演示。正式模式可读取当前工程并提议修改。", {
                    exact: true,
                })
                .waitFor();
            await assistant.getByRole("button", { name: /^提案/ }).click();
            await assistant.getByLabel("世界观 · canonical").check();
            await assistant
                .getByRole("button", { name: "整理选中资料" })
                .click();
            await assistant.getByText("演示提案", { exact: true }).waitFor();
            await assistant.getByRole("button",{name:"查看差异",exact:true}).click();
            await page.getByRole("dialog",{name:"提案差异审批"}).waitFor();
            await shot(page,"23-proposal-diff");
            await page.getByRole("dialog",{name:"提案差异审批"}).getByRole("button",{name:"关闭",exact:true}).click();
            await assistant
                .getByRole("button", { name: "批准", exact: true })
                .click();
            await acceptPrompt(page);
            await assistant
                .getByText(
                    "协作生成的提案会出现在这里，由作者确认后写入工程。",
                    { exact: true },
                )
                .waitFor();
            const studio = page.locator(".workspaceMain");
            await page
                .getByRole("button", { name: "大纲规划", exact: true })
                .click();
            await page.getByRole("main", { name: "大纲规划" }).waitFor();
            await studio.getByRole("button", { name: "创建全书规划" }).click();
            await studio
                .getByRole("button", { name: "取消新建", exact: true })
                .click();
            await studio.getByRole("button", { name: "创建全书规划" }).click();
            await studio.getByLabel("标题", { exact: true }).fill("全书主线");
            await studio
                .getByLabel("剧情目标", { exact: true })
                .fill("调查灯的秘密");
            await studio.getByRole("button", { name: "确认大纲" }).click();
            await acceptPrompt(page);
            await studio.getByRole("button", { name: /全书主线/ }).waitFor();
            await shot(page,"07-outline");
            await page
                .getByRole("button", { name: "叙事图谱", exact: true })
                .click();
            await studio.getByRole("button", { name: "新增时间点" }).click();
            await studio.getByLabel("名称", { exact: true }).fill("开门");
            await studio
                .getByLabel("逐字原文证据", { exact: true })
                .fill("推开门");
            await studio
                .getByRole("button", { name: "验证并保存叙事图谱" })
                .click();
            await acceptPrompt(page);
            await studio.getByRole("button", { name: /开门/ }).waitFor();
            await shot(page,"09-timeline");
            await studio.getByRole("button",{name:"人物与实体",exact:true}).click();
            await studio.getByRole("button",{name:"新增实体",exact:true}).waitFor();
            await shot(page,"06-entity-workspace");
            await studio.getByRole("button",{name:"长程记忆",exact:true}).click();
            await page.locator(".studioBody[data-page=memory] .studioSplit").waitFor();
            await shot(page,"10-memory");
            await page
                .getByRole("button", {
                    name: "返回稿件",
                    exact: true,
                })
                .click();

            await page
                .getByRole("button", {
                    name: "第1章",
                    exact: true,
                })
                .click();
            await page
                .getByRole("button", { name: "第1章", exact: true })
                .click();
            await page
                .getByRole("textbox", { name: "章节正文", exact: true })
                .fill("她推开门，灯还亮着，屋里很安静。");
            await shot(page,"04-canon-pending");
            await page
                .getByRole("button", { name: "保存章节", exact: true })
                .click();
            await acceptPrompt(page, "审核并保存为正式章节", "确认入库");
            await page
                .getByRole("button", { name: "版本", exact: true })
                .click();
            await page
                .getByRole("heading", { name: "版本记录", exact: true })
                .waitFor();
            await shot(page,"11-version-history");
            await page
                .getByRole("button", { name: "在稿件中打开", exact: true })
                .click();
            await page.waitForFunction(
                () =>
                    document.querySelector(".inlineProse")?.textContent ===
                    "她推开门，灯还亮着，屋里很安静。",
            );
        } finally {
            if (app) await closeTracked(app).catch(() => {});
            await rm(dir, { recursive: true, force: true });
        }
    },
);

test(
    "1.0 closure: optional graph/audit stages and atomic two-chapter revision",
    { timeout: 180000 },
    async () => {
        const dir = await mkdtemp(join(tmpdir(), "novel-closure-e2e-"));
        let app;
        try {
            app = await _electron.launch({
                executablePath,
                args: [".", "--demo"],
                env: { ...process.env, NOVEL_RUNTIME_TEST_DIR: dir },
                timeout: 30000,
            });
            const page = await trackedPage(app);
            page.setDefaultTimeout(20000);
            await page.getByText("Demo · 无网络", { exact: true }).waitFor();
            await page
                .getByRole("button", { name: "生成", exact: true })
                .click();
            await page.getByLabel("双向证据核验（+1）").check();
            await page.getByLabel("自动提取叙事图谱（+1）").check();
            for (let i = 1; i <= 2; i++) {
                if (i > 1)
                    await page
                        .getByRole("button", { name: "新建章节", exact: true })
                        .click();
                await page
                    .getByRole("button", { name: "生成", exact: true })
                    .click();
                await page
                    .getByPlaceholder("本章目标及明确约束")
                    .fill("写第" + i + "章");
                await page.getByRole("button", { name: "规划并创作" }).click();
                await page.getByRole("button", { name: "保存章节" }).click();
            await acceptPrompt(page, "审核并保存为正式章节", "确认入库");
                await page
                    .getByRole("button", { name: "第" + i + "章", exact: true })
                    .waitFor();
            }
            await page
                .getByRole("button", { name: "版本历史", exact: true })
                .click();
            const studio = page.locator(".workspaceMain");
            await studio
                .getByRole("button", { name: "跨章修订", exact: true })
                .click();
            for (let i = 1; i <= 2; i++) {
                await studio.locator('input[type="number"]').fill(String(i));
                await studio
                    .getByRole("button", { name: "打开章节", exact: true })
                    .click();
                await studio.getByLabel("批次正文").fill("修订第" + i + "章。");
                await studio
                    .getByRole("button", { name: "保留旧状态加入批次" })
                    .click();
                await studio
                    .getByText("第" + i + "章状态提议", { exact: true })
                    .waitFor();
            }
            await visualSize(app);
            await shot(page,"12-1-batch-edit");
            await studio.getByRole("button", { name: "验证完整批次" }).click();
            await studio.getByRole("button",{name:"进入提交确认"}).waitFor();
            await shot(page,"12-2-batch-impact");
            await studio.getByRole("button", { name: "进入提交确认" }).click();
            await shot(page,"12-3-batch-confirm");
            await studio.getByRole("button", { name: "提交原子修订" }).click();
            await acceptPrompt(page);
            await studio
                .getByRole("button", { name: "查看修订批次历史" })
                .click();
            await studio
                .getByRole("button", { name: "回滚最新批次" })
                .waitFor();
            await page
                .getByRole("button", { name: "稿件", exact: true })
                .click();
            await page
                .getByRole("button", { name: "第1章", exact: true })
                .click();
            await page.getByText("修订第1章。", { exact: true }).waitFor();
        } finally {
            if (app) await closeTracked(app).catch(() => {});
            await rm(dir, { recursive: true, force: true });
        }
    },
);

test(
    "Lab Runner desktop: offline and mock live suites write reports without modifying active novel",
    { timeout: 180000 },
    async () => {
        const dir = await mkdtemp(join(tmpdir(), "novel-lab-e2e-"));
        const output = join(dir, "reports");
        await mkdir(output);
        let app;
        try {
            app = await _electron.launch({
                executablePath,
                args: [".", "--demo"],
                env: { ...process.env, NOVEL_RUNTIME_TEST_DIR: dir },
                timeout: 30000,
            });
            const page = await trackedPage(app);
            page.setDefaultTimeout(30000);
            await page.getByText("Demo · 无网络", { exact: true }).waitFor();
            await page
                .getByRole("textbox", { name: "章节正文", exact: true })
                .fill("真实工作副本的测试标记，不应进入报告。");
            await page.getByText("已自动保存", { exact: true }).waitFor();
            const before = await page.evaluate(() => window.novel.status());
            await app.evaluate(({ dialog }, path) => {
                dialog.showOpenDialog = async () => ({
                    canceled: false,
                    filePaths: [path],
                });
            }, output);
            await page
                .getByRole("button", { name: "Lab Runner · 本地验收" })
                .click();
            const lab = page.getByRole("main", { name: "Lab Runner" });
            await lab.getByRole("button", { name: "运行验收" }).click();
            await page
                .getByRole("dialog", { name: "运行验收", exact: true })
                .waitFor();
            const readDuringTask = await page.evaluate(async () => ({
                assistant: await window.novel.assistantStatus(),
                studio: await window.novel.studioStatus(),
            }));
            assert.equal(readDuringTask.assistant.revision, before.revision);
            assert.equal(readDuringTask.studio.revision, before.revision);
            await assert.rejects(
                page.evaluate(() => window.novel.working({})),
                /Another task is active/,
            );
            await acceptPrompt(page, "运行验收", "开始验收");
            await lab.getByText("报告已保存", { exact: true }).waitFor();
            await lab
                .getByRole("button", { name: "标准 · 最多 20 次" })
                .click();
            await lab.getByRole("button", { name: "运行验收" }).click();
            await acceptPrompt(page, "运行验收", "开始验收");
            await lab.getByText("报告已保存", { exact: true }).waitFor();
            const dirs = await readdir(output);
            assert.equal(dirs.length, 2);
            const reports = await Promise.all(
                dirs.map((d) =>
                    readFile(join(output, d, "private", "report.json"), "utf8"),
                ),
            );
            assert.ok(
                reports.every((x) => !x.includes("真实工作副本的测试标记")),
            );
            const parsed = reports.map((x) => JSON.parse(x));
            assert.ok(
                parsed.some(
                    (x) =>
                        x.mode === "offline" &&
                        x.calls === 0 &&
                        x.cases.every((c) => c.status === "pass"),
                ),
            );
            const mock = parsed.find((x) => x.mode === "mock");
            assert.ok(mock);
            assert.equal(mock.calls, 13);
            assert.deepEqual(
                mock.cases
                    .filter((c) => c.status !== "pass")
                    .map((c) => [c.id, c.detail]),
                [],
            );
            // Create a historical report with a single failure, then verify UI-level selective rerun.
            const oldPath = join(dir, "previous-report.json");
            const old = {
                ...mock,
                cases: mock.cases.map((c) =>
                    c.id === "live-harness"
                        ? { ...c, status: "fail", detail: "previous failure" }
                        : c,
                ),
            };
            const { writeFile } = await import("node:fs/promises");
            await writeFile(oldPath, JSON.stringify(old));
            await app.evaluate(({ dialog }, path) => {
                dialog.showOpenDialog = async () => ({
                    canceled: false,
                    filePaths: [path],
                });
            }, oldPath);
            await lab.getByRole("button", { name: "导入历史报告" }).click();
            await lab.getByRole("heading", { name: /历史报告/ }).waitFor();
            assert.equal(
                await lab
                    .getByRole("checkbox", {
                        name: "live-harness",
                        exact: true,
                    })
                    .isChecked(),
                true,
            );
            assert.equal(
                await lab
                    .getByRole("checkbox", {
                        name: "live-targeted-edit",
                        exact: true,
                    })
                    .isChecked(),
                false,
            );
            await app.evaluate(({ dialog }, path) => {
                dialog.showOpenDialog = async () => ({
                    canceled: false,
                    filePaths: [path],
                });
            }, output);
            await lab.getByRole("button", { name: "运行验收" }).click();
            await acceptPrompt(page, "运行验收", "开始验收");
            await lab.getByText("报告已保存", { exact: true }).waitFor();
            const reruns = await Promise.all(
                (await readdir(output)).map(async (d) =>
                    JSON.parse(
                        await readFile(
                            join(output, d, "private", "report.json"),
                            "utf8",
                        ),
                    ),
                ),
            );
            const rerun = reruns.find((r) => r.config.sourceRunId === mock.id);
            assert.ok(rerun);
            assert.equal(rerun.calls, 6);
            assert.deepEqual(
                rerun.cases.map((c) => [c.id, c.status]),
                [["live-harness", "pass"]],
            );
            await page
                .getByRole("button", { name: "稿件", exact: true })
                .click();
            const after = await page.evaluate(() => window.novel.status());
            assert.equal(after.revision, before.revision);
            assert.equal(after.working.body, before.working.body);
            assert.equal(after.working.title, before.working.title);
            assert.deepEqual(after.usage, before.usage);
            assert.deepEqual(after.chapters, before.chapters);
        } finally {
            if (app) await closeTracked(app).catch(() => {});
            await rm(dir, { recursive: true, force: true });
        }
    },
);
