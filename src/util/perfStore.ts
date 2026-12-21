import * as DeckyUI from "@decky/ui";
import { Backend } from "./backend";

/// Steamのパフォーマンスオーバーレイ設定を操作する。
interface PerformanceStore {
    /// Steamで選択されているオーバーレイのレベル。
    msgSettingsGlobal?: { perf_overlay_level?: number };
    /// Steam側のオーバーレイのレベルを設定する。
    SetPerfOverlayLevel(level: number): void;
}

/// Steamの旧クライアントが公開するシングルトンの取得口。
interface PerformanceStoreClass {
    /// ストアのシングルトンを取得する。
    Get(): unknown;
    /// ストアの種類を識別するために使うメソッドを持つ。
    prototype: Partial<PerformanceStore> & { SetFPSLimit?: unknown };
}

/// オーバーレイを操作できるストアの実体か判定する。
function isPerformanceStore(value: unknown): value is PerformanceStore {
    return typeof value === "object" && value !== null
        && typeof (value as Partial<PerformanceStore>).SetPerfOverlayLevel === "function";
}

/// オーバーレイに使われるクラスか判定する。
function isPerformanceStoreClass(value: unknown): value is PerformanceStoreClass {
    if (typeof value !== "function") {
        return false;
    }
    const candidate = value as unknown as PerformanceStoreClass;
    return typeof candidate.Get === "function"
        && (typeof candidate.prototype?.SetPerfOverlayLevel === "function"
            || typeof candidate.prototype?.SetFPSLimit === "function");
}

/// 新しいDeckyではモジュール内の変数も検索できる。
const findScopedVariable = (DeckyUI as typeof DeckyUI & {
    /// ESモジュールの内部変数を検索する。
    findVar?: (filter: (value: unknown) => boolean) => unknown;
}).findVar;

/// 現時点で利用できるインスタンスに絞ってSteamのストアを検索する。
function findPerformanceStore(find: (filter: (value: unknown) => boolean) => unknown): PerformanceStore | undefined {
    let store: PerformanceStore | undefined;
    try {
        find((value) => {
            try {
                const candidate = isPerformanceStoreClass(value) ? value.Get() : value;
                if (isPerformanceStore(candidate)) {
                    store = candidate;
                    return true;
                }
            } catch {
                // 初期化されていない候補があれば探索を続ける。
            }
            return false;
        });
    } catch (error) {
        console.debug("[MangoPeel Neo] Steamのパフォーマンス設定の探索に失敗しました", error);
    }
    return store;
}

/// オーバーレイのレベル変更と監視を管理する。
export class prefStore {
    /// Steamから取得できたパフォーマンス設定。
    private static perfStore: PerformanceStore | undefined;

    /// 短時間だけSteamの設定を探索し、見つからなければバックエンドに切り替える。
    public static async init() {
        this.perfStore = undefined;
        const maxAttempts = 10;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const scopedStore = findScopedVariable && findPerformanceStore(findScopedVariable);
            this.perfStore = scopedStore ?? findPerformanceStore(DeckyUI.findModuleExport);
            if (this.perfStore) {
                return;
            }
            if (attempt < maxAttempts - 1) {
                await DeckyUI.sleep(100);
            }
        }
        console.warn("[MangoPeel Neo] バックエンドからオーバーレイのレベルを取得します");
    }

    public static getPerfStore(){
        return this.perfStore
    }

    public static getSteamIndex(){
        if(!this.perfStore||this.perfStore?.msgSettingsGlobal?.perf_overlay_level==undefined){
            return -1;
        }
        switch(this.perfStore?.msgSettingsGlobal?.perf_overlay_level){
            case(0):
                return 0;
            case(4):
                return 1;
            case(1):
                return 2;
            case(2):
                return 3;
            case(3):
                return 4;
            default:
                return -1;
        }
    }

    public static setSteamIndex(index:number){
        if(!this.perfStore||!this.perfStore?.SetPerfOverlayLevel){
            return false;
        }
        var target=0;
        switch(index){
            case(0):
                target = 0;
                break;
            case(1):
                target = 4;
                break;
            case(2):
                target = 1;
                break;
            case(3):
                target = 2;
                break;
            case(4):
                target = 3;
                break;
            default:
                return false;
        }
        //this.disableCallBack++;
        //setTimeout(()=>{
        //    this.disableCallBack--;
        //},1000)
        try{
            this.perfStore?.SetPerfOverlayLevel(target);
        }catch{
            return false;
        }
        return true;
    }

    /// Steamが設定を受け付けるまでレベルの変更を再試行する。
    public static async trySetSteamIndex(index: number, tryCount: number) {
        if (!this.perfStore || !Number.isInteger(index) || index < 0 || index > 4) {
            return false;
        }
        for (let attempt = 0; attempt < tryCount; attempt++) {
            if (this.setSteamIndex(index)) {
                return true;
            }
            if (attempt < tryCount - 1) {
                await DeckyUI.sleep(100);
            }
        }
        return false;
    }

    // 改为存储一个回调函数的列表
    private static overlayLevelListeners: ((newValue: number) => void)[] = [];
    private static overlayLevelIntervalID: any = null;
    private static lastKnownOverlayLevel: number | undefined = undefined;

    // 注册监听函数
    public static registerOverlayLevelListener(callback: (newValue: number) => void) {
        // 将新的回调添加进列表
        this.overlayLevelListeners.push(callback);
        // 设置初始值（如果尚未设置）
        if (this.lastKnownOverlayLevel === undefined) {
            this.lastKnownOverlayLevel = this.getSteamIndex();
        }
        // 如果定时器已经在运行，则不需要再次设置
        if (this.overlayLevelIntervalID !== null) {
            return;
        }
        // 设立定时器以周期性检查属性的变化
        this.overlayLevelIntervalID = setInterval(() => {
            var currentLevel = this.getSteamIndex();
            //获取到-1时，prefstore由于各种原因失效，使用python后端获取下标
            if (currentLevel==-1){
                //使用后端获取值并比较下标
                Backend.getSteamIndex().then((nowIndex)=>{
                    currentLevel = nowIndex;
                    if (this.lastKnownOverlayLevel !== currentLevel) {
                        // 检测到变化，通知所有回调函数
                        this.overlayLevelListeners.forEach((listener) => {
                            //if(!this.disableCallBack){
                                listener(currentLevel);
                            //}
                        });
                        this.lastKnownOverlayLevel = currentLevel; // 更新最后已知值
                    }
                })
            }
            else if (this.lastKnownOverlayLevel !== currentLevel) {
                // 检测到变化，通知所有回调函数
                this.overlayLevelListeners.forEach((listener) => {
                    //if(!this.disableCallBack){
                        listener(currentLevel);
                    //}
                });
                this.lastKnownOverlayLevel = currentLevel; // 更新最后已知值
            }
        }, 200); // 检查频率为200毫秒，根据需要调整
    }

    // 移除监听函数
    public static removeOverlayLevelListener(callback: (newValue: number) => void) {
        // 从回调列表中移除指定的回调函数
        this.overlayLevelListeners = this.overlayLevelListeners.filter(listener => listener !== callback);
        // 如果没有更多的监听器，清除定时器
        if (this.overlayLevelListeners.length === 0 && this.overlayLevelIntervalID) {
            clearInterval(this.overlayLevelIntervalID);
            this.overlayLevelIntervalID = null;
        }
    }
}
