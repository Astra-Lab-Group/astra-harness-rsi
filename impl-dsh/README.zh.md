# @astra-lab-group/astra-dsh-rsi

[English](README.md) | 中文

## 使用服务

在实例配置的插件包列表中添加一次 `@astra-lab-group/astra-dsh-rsi`。本包以 DeepSeek Harness `0.2.2-rc.3` 为基底，包含宿主插件、WebUI 和 RPC 绑定。

服务默认接受观察记录。调用 `ctx.rsi.record()` 并传入失败签名。服务将观察记录写入实例配置目录下的 `rsi/observations/`，把反复出现的失败归纳为报告。

## Alpha 版限制

宿主集成方负责提供观察记录，并调用 `ctx.rsi.sendPending()` 向已配置的对端发送报告。读取 `ctx.rsi.pendingRequests()` 不会改变待发状态。本版不自动订阅会话事件，也不自动投递报告。

改进和账本写入默认关闭。只有获得授权的开发副本才能应用候选变更。候选变更不得修改生产实例或最终评判标准。

## 构建与验证

在仓库声明的 Guix 环境中，从仓库根目录运行 `bash impl-dsh/scripts/check.sh`。可设置 `DSH_GIT_DIR` 以复用包含指定提交的现有仓库。脚本在临时导出的源码中构建插件，在隔离环境中安装测试，并将验证过的包保存到 `dist/npm/`。
