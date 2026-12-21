import { Backend} from "./backend";
import { LocalizationManager } from "../i18n/localization";
import { Settings } from "./settings";
import { Config } from "./config";
import { prefStore } from "./perfStore";



/// プラグインの初期化と終了を管理する。
export class PluginManager {
  /// Deckyがプラグインを再読み込みしても初期化と終了が重ならないようにする。
  private static lifecycle = Promise.resolve();

  /// 初期化を開始し、画面が設定を参照できる状態になったかを返す。
  public static register(): Promise<boolean> {
    const initialization = this.lifecycle.then(async () => {
      await LocalizationManager.init();
      await Config.init();
      await prefStore.init();
      await Backend.init();
      await Settings.init();
      Backend.reloadConfig();
      Backend.applyConfigs(Settings.toMangoConfigs());
      return true;
    }).catch(async (error: unknown) => {
      console.error("[MangoPeel Neo] 初期化に失敗しました", error);
      await Settings.unregister();
      return false;
    });
    this.lifecycle = initialization.then(() => {});
    return initialization;
  }

  /// 初期化の終了を待って監視を解除する。
  public static unregister(): void {
    this.lifecycle = this.lifecycle.then(() => Settings.unregister());
  }
}

