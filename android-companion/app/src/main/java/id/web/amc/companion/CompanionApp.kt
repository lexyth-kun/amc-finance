package id.web.amc.companion

import android.app.Application

class CompanionApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (Store(this).config() != null) Sync.startHeartbeat(this)
    }
}
