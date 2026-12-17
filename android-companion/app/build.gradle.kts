plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/** Kunci tanda tangan diambil dari environment (GitHub Secrets). Tanpa itu dipakai kunci debug. */
val keystorePath: String? = System.getenv("AMC_KEYSTORE_FILE")?.takeIf { it.isNotBlank() && file(it).exists() }

android {
    namespace = "id.web.amc.companion"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.web.amc.companion"
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("AMC_VERSION_CODE") ?: "1").toInt()
        versionName = "1.0.${System.getenv("AMC_VERSION_CODE") ?: "0"}"
    }

    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("AMC_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("AMC_KEY_ALIAS") ?: "amc"
                keyPassword = System.getenv("AMC_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    lint {
        abortOnError = true
        // Bahasa tunggal (Indonesia), teks ditulis langsung di kode tampilan.
        disable += setOf("SetTextI18n", "HardcodedText", "GradleDependency", "OldTargetApi", "AndroidGradlePluginVersion", "BatteryLife")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
