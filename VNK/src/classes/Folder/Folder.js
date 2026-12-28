// classes/Folder/Folder.js
import { Instance } from "../../core/Instance.js";
import { registerClass } from "../../core/ClassRegistry.js";

export class Folder extends Instance {
  static schema = {
    Name:    { default: "Folder",replicate: true },                  // overrides a parent default
    Comment: { default: "", replicate: true },       // new property
  };
}
registerClass("Folder", Folder);