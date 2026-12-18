fn main() {
    if let Ok(repo) = std::env::var("REPORADAR_GITHUB_REPOSITORY") {
        println!("cargo:rustc-env=REPORADAR_GITHUB_REPOSITORY={repo}");
    }
    tauri_build::build()
}
