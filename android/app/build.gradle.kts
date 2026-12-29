plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val site = rootDir.parentFile
val catalogDir = layout.buildDirectory.dir("generated/catalog")
val vectorDir = layout.buildDirectory.dir("generated/vectors")
val launchResources=layout.buildDirectory.dir("generated/launch")
val launchIcon by tasks.registering(Sync::class) {
    dependsOn(":art:bakeScene")
    from(project(":art").layout.buildDirectory.file("generated/sky/worlds/saturn.png"))
    into(launchResources.map { it.dir("drawable-nodpi") })
    rename { "launch_saturn.png" }
}
val catalog by tasks.registering(Exec::class) {
    inputs.files(fileTree(site) {
        include("android/tools/catalog.py", "index.html", "work.html", "blog/posts.json", "blog/*.html",
            "blog/images/*.jpg","blog/images/*.jpeg","blog/images/*.png","blog/images/*.webp","blog/images/*.svg", "assets/images/work/*", "assets/data/about-snapshot.json",
            "assets/data/resume-android.json")
    }).withPathSensitivity(PathSensitivity.RELATIVE)
    outputs.dirs(catalogDir,vectorDir)
    doFirst {
        catalogDir.get().asFile.deleteRecursively()
        vectorDir.get().asFile.deleteRecursively()
    }
    commandLine("python3", rootProject.file("tools/catalog.py"), catalogDir.get().asFile,
        "--vectors",vectorDir.get().asFile)
}

android {
    namespace = "io.github.acopensource.orbit"
    compileSdk = 36
    defaultConfig {
        applicationId = "io.github.acopensource.orbit"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner="androidx.test.runner.AndroidJUnitRunner"
    }
    packaging.dex.useLegacyPackaging = false
    buildTypes {
        getByName("release") {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
        create("preview") {
            initWith(getByName("release"))
            signingConfig = signingConfigs.getByName("debug")
            matchingFallbacks += "release"
            isProfileable = true
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets["main"].apply {
        java.srcDir(rootProject.file("common"))
        res.srcDir(launchResources)
        assets.srcDir(catalogDir)
        assets.srcDir(project(":art").layout.buildDirectory.dir("generated/illustrations"))
        assets.srcDir(project(":art").layout.buildDirectory.dir("generated/sky"))
    }
    androidResources.noCompress += listOf("orbit","pcm")
    androidResources.ignoreAssetsPatterns += listOf("!worlds","!labels.frag","!labels.vert")
}

tasks.named("preBuild") { dependsOn(catalog,launchIcon,":art:bakeFigures") }

dependencies {
    implementation("androidx.activity:activity:1.12.4")
    implementation("androidx.viewpager:viewpager:1.0.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test:core:1.7.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
}
