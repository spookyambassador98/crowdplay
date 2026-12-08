// Pure Kotlin/JVM: the wire protocol, the state reducer and the WebSocket client.
// No Android here, so it is unit-tested on the JVM and against a real server in CI.
plugins {
    id("org.jetbrains.kotlin.jvm")
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    api("com.squareup.okhttp3:okhttp:4.12.0")
    api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.9.0")
    api("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
}

tasks.test {
    useJUnitPlatform()
    // Set CROWDPLAY_SERVER=http://localhost:8787 to run the live protocol test against a real server.
    environment("CROWDPLAY_SERVER", System.getenv("CROWDPLAY_SERVER") ?: "")
    testLogging { events("passed", "skipped", "failed"); showStandardStreams = true }
}
