plugins { id("org.jetbrains.kotlin.jvm") }

dependencies { implementation("com.github.weisj:jsvg:2.1.0") }

kotlin {
    jvmToolchain(17)
    sourceSets["main"].kotlin.srcDir(rootProject.file("common"))
}

val pack = layout.buildDirectory.file("generated/sky/scene.orbit")
tasks.register<JavaExec>("bakeScene") {
    classpath = sourceSets["main"].runtimeClasspath
    mainClass.set("io.github.acopensource.orbit.BakeKt")
    val maps=layout.projectDirectory.dir("src/main/maps")
    inputs.dir(maps)
    outputs.dir(pack.map { it.asFile.resolveSibling("worlds") })
    outputs.files(pack,pack.map { it.asFile.resolveSibling("planets.orbit") })
    args(pack.get().asFile.absolutePath,maps.asFile.absolutePath)
    maxHeapSize = "288m"
}

tasks.register<JavaExec>("bakeFigures") {
    dependsOn(":app:catalog")
    classpath = sourceSets["main"].runtimeClasspath
    mainClass.set("io.github.acopensource.orbit.FiguresKt")
    val sources=project(":app").layout.buildDirectory.dir("generated/vectors")
    val fonts=project(":app").layout.projectDirectory.dir("src/main/res/font")
    val output=layout.buildDirectory.dir("generated/illustrations/figures")
    inputs.dir(sources)
    inputs.dir(fonts)
    outputs.dir(output)
    args(sources.get().asFile,fonts.asFile,output.get().asFile)
    systemProperty("java.awt.headless","true")
    maxHeapSize="256m"
}
