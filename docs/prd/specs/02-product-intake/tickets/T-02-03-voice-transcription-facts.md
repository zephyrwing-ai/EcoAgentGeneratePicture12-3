# T-02-03: 录音转写、事实抽取与逐项确认

**What to build:** 店长可以录制或上传多段商品语音，查看规范化与转写状态，读取原始转写、编辑当前文本，并审阅带原文证据的事实候选。确认后的候选写入商品字段并保留来源、确认人和确认时间；转写失败时录音保留，店长可以重新转写或手动输入，第二段录音的新候选会合并到同一商品表单。

**Queue order:** 07

**Parent spec:** [SPEC-02 商品录入](../spec.md)

**Related specs:** [SPEC-03 生成流水线](../../03-generation-pipeline/spec.md)、[SPEC-04 Web App](../../04-web-app/spec.md)

**PRD refs:** [PRD-04](../../../PRD-04-核心业务流程.md)、[PRD-06](../../../PRD-06-商品资料语音与提示词.md)、[PRD-11](../../../PRD-11-验收标准与测试场景.md)

**Blocked by:** T-03-01: Provider Gateway 与私有对象边界；T-02-01: 商品草稿、字段事实与创建向导

**Spec refs:** [SPEC-02](../spec.md) §5、§7；[SPEC-04](../../04-web-app/spec.md) §5.4；AC-INTAKE-03、AC-INTAKE-06、AC-INTAKE-07、AC-INTAKE-08、AC-INTAKE-09、AC-INTAKE-10。

**Status:** ready-for-agent

- [ ] 接受 WAV、MP3、OGG、Opus、WebM、M4A，单文件不超过 50 MB；同一商品可追加多段独立录音。
- [ ] Worker 将音频规范化为单声道 OGG Opus、16 kHz，并依次呈现已上传、规范化中、转写中、就绪和失败状态。
- [ ] 转写固定使用中文，保存不可变原始文本与可编辑文本；失败时保留录音并提供重新转写和手动输入入口。
- [ ] 事实抽取只返回商品字段集合内的候选，完成单位标准化，并为每项保存转写原文证据、置信度和确认要求。
- [ ] 价格、时长、容量和材质固定要求确认；确认候选后商品事实保存来源、确认人和确认时间。
- [ ] 第二段录音保存独立记录，新增候选以可审阅方式合并，不覆盖已确认事实。
- [ ] 音频样本、Provider Mock、Schema 校验、单位转换、证据、失败恢复、多段合并与数据隔离通过自动化测试。

## Comments

- 2026-12-03：多段录音上传、FFmpeg 单声道 16 kHz OGG Opus 规范化、Worker 状态流转、Provider Mock/真实转写适配、事实候选 Schema、事实标准化、证据保留、手动输入、重新转写与逐项确认已落地。确认候选写入商品事实，已确认事实不会被新录音覆盖。
- 当前未勾选验收项：真实 PostgreSQL、MinIO、对象存储和浏览器端到端测试尚未执行；真实 Provider smoke 仍需要凭证与计费素材。
