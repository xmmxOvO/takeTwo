# TakeTwo

新手直接照着跑：打开任意国内外能动手操作项目的 Agent，点新任务，选一个单独的空文件夹，再点击 [复制这段建站提示词](prompts/start.txt)，打开文件用右上角复制图标或选中全文，把整段给 Agent，等它打开预览和样图就行。

![TakeTwo 预览](public/lobby.jpg)

TakeTwo 里有双图 `Duo · 2 photos`（实测案例是粉衣兔耳和黑衣白帽双人说唱）和单图 `Solo · 1 photo`。默认是模拟演示机器人，样图来自 `samples`。注意默认 15s 720P 一次会用完 120 站内分，建议两次都选 4s 480P，每次只用 16。接入真实 Wan 3.0 后才会使用授权图片，模型可能产生费用，密钥永远不贴对话框、截图或提交仓库。双图真实请求依赖课件公网静音参考片，商用须另行取得视频、音乐等授权，音轨只可用授权素材。

想改站可以用 [双图改站提示词](prompts/duo.txt) 和 [单图改站提示词](prompts/solo.txt)；想看底层写法，这里有 [双图模型指令原文](prompts/model-duo.txt) 和 [单图模型指令原文](prompts/model-solo.txt)（已内置，不用粘贴）。

致谢浅水虾 qianshuixia，原始仓库 https://github.com/qianshuixia/shrimpreel ，保留原 MIT [LICENSE](LICENSE)。

我还有个提醒：双人说唱拿来练手就好，别指望照抄就赚钱。多去观察海外正在升温的新玩法，比如节日视频。现在就能动手做一步：去海外短视频平台搜下一个即将到来的节日词，挑 3 条刚起量的短片记下画面结构，回到这里换成你的授权素材试跑一条 4s 小样。
