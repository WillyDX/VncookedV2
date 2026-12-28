//He-lo glue code!
//This isn't really glue code, it just loads every class, classes can be loaded in real time, but it's better to load them here, no lag

//Here we load all the classes, so they can be used in the engine, and also so they can be used in the console, for testing and stuff
//This could be done automatically and order of laoding doesn't really matter rn, but it's like this for compatibility
//(I could use vite's functions to load all files in a folder, but some who downloads this might not be using vite, so it's better to do it like this)
//You can actually load classes however the fuck you want and even asyncronouslt if I'm not wrong, but this is lowk tuff
import "./Folder/Folder.js"
import "./BasePart/BasePart.js"
import "./Part/Part.js"
import "./Constraint/Constraint.js"
import "./WeldConstraint/WeldConstraint.js"
